import { SignJWT, generateKeyPair } from "jose";

import { createFirebaseTokenVerifier } from "../auth-identity/firebase-token-verifier.js";
import type { RecoveredSimulationState } from "../../../simulation/src/event-recovery/event-recovery.js";
import { InMemorySimulationSnapshotStore, buildSimulationSnapshotSections } from "../../../simulation/src/snapshot-store/snapshot-store.js";

process.env.GATEWAY_MIN_BOOTSTRAP_INTERVAL_MS = "0";
process.env.GATEWAY_MAX_CONCURRENT_BOOTSTRAPS = "999";

export const silentLog = {
  info: () => undefined,
  error: () => undefined
};

// Real RS256-signed Firebase-shaped ID tokens. The gateway verifies signature,
// issuer, audience and expiry, so tests sign with a throwaway key and inject
// the matching verifier via `firebaseTokenVerifier`.
const testSigningKeys = await generateKeyPair("RS256");
export const TEST_FIREBASE_PROJECT_ID = "border-empires-test";
export const testFirebaseTokenVerifier = createFirebaseTokenVerifier({
  projectId: TEST_FIREBASE_PROJECT_ID,
  keySet: async () => testSigningKeys.publicKey
});

export const firebaseJwtFor = async (payload: Record<string, unknown>): Promise<string> =>
  new SignJWT(payload)
    .setProtectedHeader({ alg: "RS256", kid: "test-key", typ: "JWT" })
    .setIssuer(`https://securetoken.google.com/${TEST_FIREBASE_PROJECT_ID}`)
    .setAudience(TEST_FIREBASE_PROJECT_ID)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(testSigningKeys.privateKey);

export type TestWebSocket = {
  readonly readyState: number;
  readonly CLOSED: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: "open", listener: () => void, options?: { once?: boolean }): void;
  addEventListener(type: "message", listener: (event: { data: string }) => void, options?: { once?: boolean }): void;
  addEventListener(type: "close", listener: () => void, options?: { once?: boolean }): void;
};

export type BufferedSocket = {
  socket: TestWebSocket;
  nextJsonMessage: (label: string, timeoutMs?: number) => Promise<Record<string, unknown>>;
};

const WebSocketCtor = (globalThis as typeof globalThis & { WebSocket?: new (url: string) => TestWebSocket }).WebSocket;

export const withTimeout = async <T>(label: string, task: Promise<T>, timeoutMs = 5_000): Promise<T> => {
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

export const openSocket = async (url: string): Promise<BufferedSocket> => {
  if (!WebSocketCtor) throw new Error("global WebSocket is unavailable in this runtime");
  const socket = new WebSocketCtor(url);
  const queuedMessages: string[] = [];
  const pendingResolvers: Array<(payload: string) => void> = [];
  socket.addEventListener("message", (event) => {
    const nextResolver = pendingResolvers.shift();
    if (nextResolver) {
      nextResolver(event.data);
      return;
    }
    queuedMessages.push(event.data);
  });
  await withTimeout(
    `socket open (${url})`,
    new Promise<void>((resolve) => {
      socket.addEventListener("open", () => resolve(), { once: true });
    })
  );
  return {
    socket,
    // LOGIN_PHASE is progress-only noise sent throughout the AUTH handler
    // (see gateway-app.ts) to keep the client's busy-modal from freezing on a
    // large empire — it can now arrive at almost any point between AUTH and
    // INIT, so tests waiting for a specific reply must transparently skip it
    // rather than every caller re-implementing the same filter.
    nextJsonMessage: async (label: string, timeoutMs?: number) => {
      for (;;) {
        const queued = queuedMessages.shift();
        const parsed = queued
          ? (JSON.parse(queued) as Record<string, unknown>)
          : (JSON.parse(
              await withTimeout(
                `message ${label}`,
                new Promise<string>((resolve) => {
                  pendingResolvers.push(resolve);
                }),
                timeoutMs
              )
            ) as Record<string, unknown>);
        if (parsed.type === "LOGIN_PHASE") continue;
        return parsed;
      }
    }
  };
};

export const closeSocket = async (socket: TestWebSocket): Promise<void> => {
  if (socket.readyState === socket.CLOSED) return;
  const closed = withTimeout(
    "socket close",
    new Promise<void>((resolve) => {
      socket.addEventListener("close", () => resolve(), { once: true });
    })
  );
  socket.close();
  await closed;
};

export const nextNonBootstrapMessage = async (
  socket: BufferedSocket,
  label: string,
  timeoutMs?: number
): Promise<Record<string, unknown>> => {
  for (;;) {
    const message = await socket.nextJsonMessage(label, timeoutMs);
    if (message.type === "PLAYER_UPDATE") {
      continue;
    }
    // Ambient connect-time state pushes, not responses to the command under
    // test: the live subscribe delivers the authoritative reach border and the
    // visible Aether Tower shields and the island name list to every socket as
    // it joins (live-subscribe-reach-push.ts). HOUSE_CHARGES is replayed on
    // connect the same way (player-message-replay.ts); left unskipped, the
    // Manufactory test read it in place of COMMAND_QUEUED under load.
    if (message.type === "REACH_UPDATE" || message.type === "AETHER_SHIELDS" || message.type === "ISLAND_NAMES" || message.type === "LONGEST_ROAD" || message.type === "HOUSE_CHARGES") {
      continue;
    }
    // The subscribe also states the scout drone: `flight: null` while docked, so a client never
    // keeps a flight the simulation lost in a restart (scout-drone-runtime.ts sendTo).
    if (message.type === "SCOUT_DRONE" && message.flight === null) {
      continue;
    }
    // An offer also lands in the two Houses' message thread (house-thread-offers.ts), pushed as it is
    // recorded, ahead of the offer's own ALLIANCE_UPDATE / TRUCE_UPDATE.
    if (message.type === "HOUSE_THREAD_ENTRY") {
      continue;
    }
    if (message.type === "TILE_DELTA_BATCH" && typeof message.commandId === "string" && message.commandId.startsWith("bootstrap:")) {
      continue;
    }
    return message;
  }
};

export const nextCommandMessage = async (
  socket: BufferedSocket,
  label: string,
  commandId: string,
  type?: string
): Promise<Record<string, unknown>> => {
  for (;;) {
    const message = await nextNonBootstrapMessage(socket, label);
    if (message.commandId !== commandId) {
      continue;
    }
    if (typeof type === "string" && message.type !== type) {
      continue;
    }
    return message;
  }
};

export const nextTypedMessage = async (
  socket: BufferedSocket,
  label: string,
  type: string
): Promise<Record<string, unknown>> => {
  for (;;) {
    const message = await nextNonBootstrapMessage(socket, label);
    if (message.type === type) return message;
  }
};

export const nextMatchingMessage = async (
  socket: BufferedSocket,
  label: string,
  predicate: (message: Record<string, unknown>) => boolean,
  timeoutMs?: number
): Promise<Record<string, unknown>> => {
  for (;;) {
    const message = await nextNonBootstrapMessage(socket, label, timeoutMs);
    if (predicate(message)) return message;
  }
};

export const waitUntil = async (predicate: () => boolean | Promise<boolean>, timeoutMs = 1_000): Promise<void> => {
  const startedAt = Date.now();
  while (!(await predicate())) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("timed out waiting for condition");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

export const flushScheduledTasks = (
  scheduled: Array<{ delayMs: number; task: () => void }>,
  startIndex = 0,
  maxRuns = 20
): void => {
  let runs = 0;
  for (let index = startIndex; index < scheduled.length && runs < maxRuns; index += 1) {
    scheduled[index]?.task();
    runs += 1;
  }
};

export const createStartupSnapshotStore = async (initialState: RecoveredSimulationState): Promise<InMemorySimulationSnapshotStore> => {
  const snapshotStore = new InMemorySimulationSnapshotStore();
  await snapshotStore.saveSnapshot({
    lastAppliedEventId: 0,
    snapshotSections: buildSimulationSnapshotSections({
      initialState,
      commands: [],
      eventsByCommandId: new Map()
    }),
    createdAt: 1_000
  });
  return snapshotStore;
};

/**
 * A runtime `scheduleAfter` for tests that drive timers by hand: real timers
 * (combat locks, settles, builds) are captured into `captured`, while delay-0
 * tasks -- job-queue drains for background-scheduled commands such as the
 * CHECK_STRANDED_REGION the gateway forwards from SUBSCRIBE_CHUNKS -- run on
 * the next microtask, as they would in production, instead of being mistaken
 * for a timer the test should fire.
 */
export const captureTimersRunningDrains =
  (captured: Array<{ delayMs: number; task: () => void }>) =>
  (delayMs: number, task: () => void): void => {
    if (delayMs === 0) {
      queueMicrotask(task);
      return;
    }
    captured.push({ delayMs, task });
  };

/**
 * Records `playerIds` as met on the sender's profile for the INIT's season, as the
 * client does on sight: offers to a House not met are refused (diplomacy-contact-gate.ts).
 */
export const meetHouses = async (socket: BufferedSocket, init: Record<string, unknown>, playerIds: string[]): Promise<void> => {
  const seasonId = (init as { config?: { season?: { seasonId?: string } } }).config?.season?.seasonId;
  if (init.type !== "INIT" || !seasonId) throw new Error(`expected an INIT with a season id, got ${String(init.type)}`);
  socket.socket.send(JSON.stringify({ type: "SET_HINT_STATE", metPlayerIds: playerIds, metPlayersSeasonId: seasonId }));
  await nextTypedMessage(socket, "met houses saved", "HINT_STATE_SET");
};
