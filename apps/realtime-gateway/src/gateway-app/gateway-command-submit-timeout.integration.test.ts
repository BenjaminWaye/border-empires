import { afterEach, describe, expect, it, vi } from "vitest";

import { InMemoryGatewayCommandStore } from "../command-store/command-store.js";
import { createRealtimeGatewayApp } from "./gateway-app.js";

type TestWebSocket = {
  readonly readyState: number;
  readonly CLOSED: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: "open", listener: () => void, options?: { once?: boolean }): void;
  addEventListener(type: "message", listener: (event: { data: string }) => void, options?: { once?: boolean }): void;
  addEventListener(type: "close", listener: () => void, options?: { once?: boolean }): void;
};

const WebSocketCtor = (globalThis as typeof globalThis & { WebSocket?: new (url: string) => TestWebSocket }).WebSocket;

const withTimeout = async <T>(label: string, task: Promise<T>, timeoutMs = 2_000): Promise<T> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<T>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error(`timed out waiting for ${label}`)), timeoutMs);
      })
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

const openSocket = async (url: string): Promise<TestWebSocket> => {
  if (!WebSocketCtor) throw new Error("global WebSocket is unavailable in this runtime");
  const socket = new WebSocketCtor(url);
  await withTimeout(
    `socket open (${url})`,
    new Promise<void>((resolve) => {
      socket.addEventListener("open", () => resolve(), { once: true });
    })
  );
  return socket;
};

const waitForMessage = async <T extends Record<string, unknown>>(
  socket: TestWebSocket,
  label: string,
  predicate: (message: T) => boolean,
  timeoutMs = 2_500
): Promise<T> =>
  withTimeout(
    label,
    new Promise<T>((resolve) => {
      const onMessage = (event: { data: string }) => {
        const parsed = JSON.parse(event.data) as T;
        if (!predicate(parsed)) return;
        resolve(parsed);
      };
      socket.addEventListener("message", onMessage);
    }),
    timeoutMs
  );

describe("gateway command submit timeout handling", () => {
  const openApps: Array<{ close: () => Promise<void> }> = [];

  afterEach(async () => {
    while (openApps.length > 0) {
      await openApps.pop()?.close();
    }
  });

  it("returns SIMULATION_UNAVAILABLE when command submit hangs beyond timeout", async () => {
    const app = await createRealtimeGatewayApp({
      logger: false,
      port: 0,
      defaultHumanPlayerId: "player-1",
      commandStore: new InMemoryGatewayCommandStore(),
      simulationSubmitTimeoutMs: 75,
      simulationSubmitHardTimeoutMs: 600,
      simulationClient: {
        preparePlayer: async () => ({ playerId: "player-1", spawned: false }),
        submitCommand: async () =>
          await new Promise<void>(() => {
            // Intentionally unresolved to simulate a hung submit RPC.
          }),
        subscribePlayer: async () => ({
          playerId: "player-1",
          tiles: []
        }),
        unsubscribePlayer: async () => undefined,
        getSubscriptionNamespace: async () => "1",
        ping: async () => undefined,
        streamEvents: (_listener, options) => {
          options?.onConnect?.();
          return () => undefined;
        }
      }
    });
    const started = await app.start();
    openApps.push(app);

    const socket = await openSocket(started.wsUrl);
    socket.send(JSON.stringify({ type: "AUTH", token: "player-1" }));
    await expect(waitForMessage(socket, "init", (message) => message.type === "INIT")).resolves.toMatchObject({
      type: "INIT"
    });

    socket.send(
      JSON.stringify({
        type: "EXPAND",
        fromX: 324,
        fromY: 186,
        toX: 325,
        toY: 186,
        commandId: "cmd-submit-timeout",
        clientSeq: 1
      })
    );

    await expect(waitForMessage(socket, "queued", (message) => message.type === "COMMAND_QUEUED")).resolves.toMatchObject({
      type: "COMMAND_QUEUED",
      commandId: "cmd-submit-timeout"
    });
    await expect(waitForMessage(socket, "submit-timeout error", (message) => message.type === "ERROR")).resolves.toMatchObject({
      type: "ERROR",
      commandId: "cmd-submit-timeout",
      code: "SIMULATION_UNAVAILABLE",
      message: "command could not be queued in simulation"
    });

    socket.close();
  });

  // Bug reports d96e99f7 / 6cf5523b: the simulation thread stalled ~3s, the
  // 2.5s submit timeout fired, and the player saw "Simulation unavailable"
  // with the action rolled back, while the un-cancelled RPC still landed and
  // the simulation applied the command anyway.
  it("waits past the soft timeout for a submit the busy simulation answers late", async () => {
    const submitCommand = vi.fn(async () => await new Promise<void>((resolve) => setTimeout(resolve, 900)));
    const app = await createRealtimeGatewayApp({
      logger: false,
      port: 0,
      defaultHumanPlayerId: "player-1",
      commandStore: new InMemoryGatewayCommandStore(),
      simulationSubmitTimeoutMs: 500, // the gateway's floor
      simulationSubmitHardTimeoutMs: 3_000,
      simulationClient: {
        preparePlayer: async () => ({ playerId: "player-1", spawned: false }),
        submitCommand,
        subscribePlayer: async () => ({ playerId: "player-1", tiles: [] }),
        unsubscribePlayer: async () => undefined,
        getSubscriptionNamespace: async () => "1",
        ping: async () => undefined,
        streamEvents: (_listener, options) => {
          options?.onConnect?.();
          return () => undefined;
        }
      }
    });
    const started = await app.start();
    openApps.push(app);

    const socket = await openSocket(started.wsUrl);
    socket.send(JSON.stringify({ type: "AUTH", token: "player-1" }));
    await waitForMessage(socket, "init", (message) => message.type === "INIT");

    const errors: Array<Record<string, unknown>> = [];
    socket.addEventListener("message", (event) => {
      const parsed = JSON.parse(event.data) as Record<string, unknown>;
      if (parsed.type === "ERROR") errors.push(parsed);
    });
    socket.send(JSON.stringify({ type: "EXPAND", fromX: 324, fromY: 186, toX: 325, toY: 186, commandId: "cmd-slow-submit", clientSeq: 1 }));
    await waitForMessage(socket, "queued", (message) => message.type === "COMMAND_QUEUED");

    await new Promise<void>((resolve) => setTimeout(resolve, 1_300));
    expect(submitCommand).toHaveBeenCalledTimes(1);
    expect(errors).toEqual([]);

    socket.close();
  });

  it("rejects frontier commands while the simulation event stream is disconnected even if ping still succeeds", async () => {
    const streamState = { onDisconnect: undefined as ((error: Error | null) => void) | undefined };
    const app = await createRealtimeGatewayApp({
      logger: false,
      port: 0,
      defaultHumanPlayerId: "player-1",
      commandStore: new InMemoryGatewayCommandStore(),
      simulationClient: {
        preparePlayer: async () => ({ playerId: "player-1", spawned: false }),
        submitCommand: vi.fn(async () => undefined),
        subscribePlayer: async () => ({
          playerId: "player-1",
          tiles: []
        }),
        unsubscribePlayer: async () => undefined,
        getSubscriptionNamespace: async () => "1",
        ping: async () => undefined,
        streamEvents: (_listener, options) => {
          options?.onConnect?.();
          streamState.onDisconnect = options?.onDisconnect;
          return () => undefined;
        }
      }
    });
    const started = await app.start();
    openApps.push(app);

    const socket = await openSocket(started.wsUrl);
    socket.send(JSON.stringify({ type: "AUTH", token: "player-1" }));
    await expect(waitForMessage(socket, "init", (message) => message.type === "INIT")).resolves.toMatchObject({
      type: "INIT"
    });

    streamState.onDisconnect?.(new Error("stream offline"));

    socket.send(
      JSON.stringify({
        type: "EXPAND",
        fromX: 324,
        fromY: 186,
        toX: 325,
        toY: 186,
        commandId: "cmd-stream-offline",
        clientSeq: 1
      })
    );

    await expect(waitForMessage(socket, "stream offline error", (message) => message.type === "ERROR")).resolves.toMatchObject({
      type: "ERROR",
      code: "SERVER_STARTING",
      message: "Realtime simulation is temporarily unavailable. Retry shortly."
    });

    socket.close();
  });
});
