import { afterEach, describe, expect, it } from "vitest";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { FakeWebSocket, createState, bindWithDeps } from "./client-network.error-regression.test-helpers.js";

// Playtest Run 6, day 6: an accepted order changed nothing on screen. ACTION_ACCEPTED now puts one short
// line on the target tile ("Attack sent" / "Expanding"), and only once the server has accepted it.
const accepted = (actionType: "ATTACK" | "EXPAND", target: { x: number; y: number }, commandId = "c-1") => JSON.stringify({
  type: "ACTION_ACCEPTED", actionType, commandId, clientSeq: 2, target, origin: { x: target.x + 1, y: target.y }, resolvesAt: Date.now() + 3_000
});

const inFlight = (actionType: "ATTACK" | "EXPAND", target: { x: number; y: number }) => {
  const state = createState();
  state.actionInFlight = true;
  state.actionAcceptedAck = false;
  state.actionStartedAt = Date.now();
  state.actionTargetKey = `${target.x},${target.y}`;
  state.actionCurrent = { x: target.x, y: target.y, retries: 0, actionType, commandId: "c-1", clientSeq: 2 };
  state.capture = undefined;
  return state;
};

const labels = (): string[] => pendingActionMarkers().map((m) => `${m.label}@${m.x},${m.y}`);

afterEach(() => resetActionMarkers());

describe("accepted-order confirmation", () => {
  it("says \"Attack sent\" on the target once the server accepts the attack", () => {
    const state = inFlight("ATTACK", { x: 10, y: 11 });
    const ws = new FakeWebSocket();
    bindWithDeps(state, ws);
    expect(labels()).toEqual([]);
    ws.emit("message", { data: accepted("ATTACK", { x: 10, y: 11 }) });
    expect(labels()).toEqual(["Attack sent@10,11"]);
  });

  it("says \"Expanding\" for a hand-ordered claim", () => {
    const state = inFlight("EXPAND", { x: 4, y: 5 });
    const ws = new FakeWebSocket();
    bindWithDeps(state, ws);
    ws.emit("message", { data: accepted("EXPAND", { x: 4, y: 5 }) });
    expect(labels()).toEqual(["Expanding@4,5"]);
  });

  it("stays quiet for an Expand To hop and for an ack the client ignores", () => {
    const state = inFlight("EXPAND", { x: 4, y: 5 });
    state.capture = { silent: true, target: { x: 4, y: 5 } } as typeof state.capture;
    const ws = new FakeWebSocket();
    bindWithDeps(state, ws);
    ws.emit("message", { data: accepted("EXPAND", { x: 4, y: 5 }) });
    // Not this client's command: dropped, so no confirmation either.
    ws.emit("message", { data: accepted("ATTACK", { x: 30, y: 30 }, "someone-else") });
    expect(labels()).toEqual([]);
  });
});
