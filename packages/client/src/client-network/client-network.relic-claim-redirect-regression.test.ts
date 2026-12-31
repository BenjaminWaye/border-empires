import { describe, expect, it } from "vitest";
import { FakeWebSocket, createState, bindWithDeps } from "./client-network.error-regression.test-helpers.js";

// Fast playtest run 2, pt-explorer: a claim of a relic's outer tile is answered for the relic's centre
// (superTileActionTarget), so the accept and the result name another tile than the one sent. The dispatch slot was
// then never freed: every later expansion and garrison waited until the player reloaded.
const EDGE = { x: 159, y: 145 };
const CENTRE = { x: 159, y: 146 };
const COMMAND_ID = "9632b62a-a349-4c25-9f55-b18a67857c53";

const emit = (ws: FakeWebSocket, message: Record<string, unknown>): void => ws.emit("message", { data: JSON.stringify(message) });

describe("claiming a relic by its outer tile", () => {
  it("frees the dispatch slot when the server answers for the relic's centre", () => {
    const state = createState();
    state.actionInFlight = true;
    state.actionAcceptedAck = false;
    state.actionStartedAt = Date.now();
    state.actionTargetKey = "159,145";
    state.actionCurrent = { ...EDGE, retries: 0, actionType: "EXPAND", commandId: COMMAND_ID, clientSeq: 2 };
    const ws = new FakeWebSocket();
    bindWithDeps(state, ws);
    const answer = { actionType: "EXPAND", commandId: COMMAND_ID, clientSeq: 2, origin: { x: 159, y: 144 }, target: CENTRE };

    emit(ws, { type: "ACTION_ACCEPTED", ...answer, resolvesAt: Date.now() + 8_000 });
    expect(state.actionInFlight).toBe(true);

    emit(ws, { type: "FRONTIER_RESULT", ...answer });
    expect(state.actionInFlight).toBe(false);
    expect(state.actionCurrent).toBeUndefined();
    expect(state.actionTargetKey).toBe("");
  });
});
