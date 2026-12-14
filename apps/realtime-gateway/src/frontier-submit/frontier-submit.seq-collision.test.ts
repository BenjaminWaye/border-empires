import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { InMemoryGatewayCommandStore, type GatewayCommandStore } from "../command-store/command-store.js";
import { WorkerBackedGatewayCommandStore } from "../sqlite-command-store-worker/worker-backed-command-store.js";
import { submitFrontierCommand } from "./frontier-submit.js";

// Bug report 09cc1107 (prod, 2026-12-14): a reconnect INIT reset the client's
// seq counter back onto a seq it had already used for a SETTLE. The next EXPAND
// reused that seq, the gateway's (player, clientSeq) dedup returned the old
// SETTLE, and the EXPAND was never submitted to the simulation.

const SETTLE: CommandEnvelope = {
  commandId: "old-settle",
  sessionId: "session-old",
  playerId: "player-1",
  clientSeq: 8634,
  issuedAt: 1000,
  type: "SETTLE",
  payloadJson: "{\"x\":494,\"y\":219}"
};

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!();
});

const stores: Array<[string, () => Promise<GatewayCommandStore>]> = [
  ["in-memory", async () => new InMemoryGatewayCommandStore()],
  [
    "sqlite worker",
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "seq-collision-test-"));
      const store = new WorkerBackedGatewayCommandStore({ sqlitePath: join(dir, "commands.sqlite"), applySchema: true });
      await store.waitUntilReady();
      cleanups.push(async () => {
        await store.close();
        await rm(dir, { recursive: true, force: true });
      });
      return store;
    }
  ]
];

const submitExpand = async (
  commandStore: GatewayCommandStore,
  session: { sessionId: string; playerId: string; nextClientSeq: number; nextServerAssignedClientSeq: number },
  clientSeq: number
) => {
  const payloads: unknown[] = [];
  const submitted: CommandEnvelope[] = [];
  const events: Array<{ event: string; payload: Record<string, unknown> }> = [];
  await submitFrontierCommand(
    session,
    { type: "EXPAND", fromX: 488, fromY: 219, toX: 489, toY: 220, commandId: "new-expand", clientSeq },
    {
      now: () => 2000,
      commandStore,
      recordGatewayEvent: (_level, event, payload) => events.push({ event, payload }),
      submitCommand: async (command) => {
        submitted.push(command);
      },
      sendJson: (payload) => payloads.push(payload)
    }
  );
  return { payloads, submitted, events };
};

const newSession = () => ({ sessionId: "session-new", playerId: "player-1", nextClientSeq: 8634, nextServerAssignedClientSeq: -1 });

describe.each(stores)("submitFrontierCommand clientSeq collision (%s store)", (_name, makeStore) => {
  it("stores a different command on a taken seq under a server-assigned seq and submits it", async () => {
    const commandStore = await makeStore();
    await commandStore.persistQueuedCommand(SETTLE, 1001);

    const { payloads, submitted, events } = await submitExpand(commandStore, newSession(), 8634);

    expect(payloads).toEqual([{ type: "COMMAND_QUEUED", commandId: "new-expand", clientSeq: -2 }]);
    expect(submitted.map((command) => [command.commandId, command.clientSeq])).toEqual([["new-expand", -2]]);
    expect(events.find((entry) => entry.event === "gateway_command_client_seq_reassigned")?.payload).toMatchObject({
      requestedClientSeq: 8634,
      assignedClientSeq: -2,
      collidedCommandId: "old-settle"
    });
    await expect(commandStore.findByPlayerSeq("player-1", 8634)).resolves.toMatchObject({ commandId: "old-settle" });
  });

  it("does not treat a retry of a resolved or rejected command as a resend of it", async () => {
    const commandStore = await makeStore();
    await commandStore.persistQueuedCommand({ ...SETTLE, type: "EXPAND", payloadJson: "{\"fromX\":488,\"fromY\":219,\"toX\":489,\"toY\":220}" }, 1001);
    await commandStore.markRejected("old-settle", 1100, "EXPAND_INVALID", "no");

    const { submitted } = await submitExpand(commandStore, newSession(), 8634);

    expect(submitted.map((command) => command.commandId)).toEqual(["new-expand"]);
  });

  it("answers a pending same-content resend with the stored command and counts the skip", async () => {
    const commandStore = await makeStore();
    await commandStore.persistQueuedCommand({ ...SETTLE, type: "EXPAND", payloadJson: "{\"fromX\":488,\"fromY\":219,\"toX\":489,\"toY\":220}" }, 1001);

    const { payloads, submitted, events } = await submitExpand(commandStore, newSession(), 8634);

    expect(payloads).toEqual([{ type: "COMMAND_QUEUED", commandId: "old-settle", clientSeq: 8634 }]);
    expect(submitted).toEqual([]);
    expect(events.some((entry) => entry.event === "gateway_command_deduped_by_client_seq")).toBe(true);
  });

  it("keeps the reassigned seq when the client resends the command under its original seq", async () => {
    const commandStore = await makeStore();
    await commandStore.persistQueuedCommand(SETTLE, 1001);
    const session = newSession();
    await submitExpand(commandStore, session, 8634);

    const resend = await submitExpand(commandStore, session, 8634);

    expect(resend.payloads).toEqual([{ type: "COMMAND_QUEUED", commandId: "new-expand", clientSeq: -2 }]);
    expect(resend.submitted.map((command) => command.clientSeq)).toEqual([-2]);
    expect(resend.events.some((entry) => entry.event === "gateway_command_client_seq_reassigned")).toBe(false);
  });
});
