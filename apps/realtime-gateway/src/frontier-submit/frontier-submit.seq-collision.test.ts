import { describe, expect, it } from "vitest";

import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { InMemoryGatewayCommandStore } from "../command-store/command-store.js";
import { submitFrontierCommand } from "./frontier-submit.js";

// Bug report 09cc1107 (prod, 2026-12-14): a reconnect INIT reset the client's
// seq counter back onto a seq it had already used for a SETTLE. The next EXPAND
// reused that seq, the gateway's (player, clientSeq) dedup returned the old
// SETTLE, and the EXPAND was never submitted to the simulation.
describe("submitFrontierCommand clientSeq collision with a different command", () => {
  it("reassigns a fresh clientSeq and still submits the new command", async () => {
    const commandStore = new InMemoryGatewayCommandStore();
    await commandStore.persistQueuedCommand(
      {
        commandId: "old-settle",
        sessionId: "session-old",
        playerId: "player-1",
        clientSeq: 8634,
        issuedAt: 1000,
        type: "SETTLE",
        payloadJson: "{\"x\":494,\"y\":219}"
      },
      1001
    );
    const payloads: unknown[] = [];
    const submitted: CommandEnvelope[] = [];
    const events: Array<{ event: string; payload: Record<string, unknown> }> = [];

    await submitFrontierCommand(
      { sessionId: "session-new", playerId: "player-1", nextClientSeq: 8634, nextServerAssignedClientSeq: -1 },
      { type: "EXPAND", fromX: 488, fromY: 219, toX: 489, toY: 220, commandId: "new-expand", clientSeq: 8634 },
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

    expect(payloads).toEqual([{ type: "COMMAND_QUEUED", commandId: "new-expand", clientSeq: 8635 }]);
    expect(submitted).toHaveLength(1);
    expect(submitted[0]).toMatchObject({ commandId: "new-expand", clientSeq: 8635, type: "EXPAND" });
    expect(events.find((entry) => entry.event === "gateway_command_client_seq_reassigned")?.payload).toMatchObject({
      commandId: "new-expand",
      requestedClientSeq: 8634,
      assignedClientSeq: 8635,
      collidedCommandId: "old-settle"
    });
    await expect(commandStore.findByPlayerSeq("player-1", 8634)).resolves.toMatchObject({ commandId: "old-settle" });
  });
});
