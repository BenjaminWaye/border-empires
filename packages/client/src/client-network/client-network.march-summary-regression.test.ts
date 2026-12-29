import { afterEach, describe, expect, it } from "vitest";
import { FakeWebSocket, bind, createState } from "../client-network-init-message/client-network-test-harness.js";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";

const labels = (): string[] => pendingActionMarkers().map((m) => `${m.label}@${m.x},${m.y}`);
const send = (ws: FakeWebSocket, msg: Record<string, unknown>): void => ws.emit("message", { data: JSON.stringify(msg) });
const owned = (x: number, y: number, extra: Record<string, unknown> = {}) => ({ x, y, terrain: "LAND", fogged: false, ownerId: "me", ownershipState: "FRONTIER", ...extra });
const flagOf = (mode: "MARCH" | "ADVANCE" | "HOLD", targetX?: number, targetY?: number) =>
  ({ ownerId: "me", amount: 600, mode, ...(targetX !== undefined ? { targetX, targetY } : {}), updatedAt: 1 });
type Pt = { x: number; y: number };
let seq = 0;
// The server's id names the target tile, not the flag (territory-automation-command-id.ts).
const stepId = (target: Pt): string => `territory-auto:muster-march:me:${target.x},${target.y}:1000:${++seq}`;
const later = (): number => Date.now() + 10_000;

/** An EXPAND step as the gateway sends it: ACTION_ACCEPTED naming the flag (no COMBAT_START), then FRONTIER_RESULT and no COMBAT_RESULT. */
const claimed = (ws: FakeWebSocket, commandId: string, origin: Pt, target: Pt, manpower = 10): void =>
  send(ws, { type: "FRONTIER_RESULT", commandId, actionType: "EXPAND", origin, target, manpowerDelta: -manpower });
const expandStep = (ws: FakeWebSocket, flag: Pt, origin: Pt, target: Pt, manpower = 10): void => {
  const commandId = stepId(target);
  send(ws, { type: "ACTION_ACCEPTED", commandId, actionType: "EXPAND", origin, target, resolvesAt: later(), transitEndsAt: later(), musterOrigin: flag });
  claimed(ws, commandId, origin, target, manpower);
};
/** An ATTACK step: COMBAT_START naming the flag, then COMBAT_RESULT. */
const attackStart = (ws: FakeWebSocket, flag: Pt, origin: Pt, target: Pt): string => {
  const commandId = stepId(target);
  send(ws, { type: "COMBAT_START", commandId, origin, target, musterOrigin: flag, transitEndsAt: later(), resolvesAt: later() });
  return commandId;
};
const attackResult = (ws: FakeWebSocket, commandId: string, origin: Pt, target: Pt, won: boolean, manpower: number, changes: unknown[]): void =>
  send(ws, { type: "COMBAT_RESULT", commandId, attackType: "ATTACK", attackerWon: won, manpowerDelta: -manpower, defenderOwnerId: "rival", origin, target, changes });
const flagUpdate = (ws: FakeWebSocket, at: Pt, muster: Record<string, unknown> | undefined, ownerId = "me"): void =>
  send(ws, { type: "TILE_DELTA_BATCH", tiles: [{ ...at, ownerId, ownershipState: "SETTLED", musterJson: muster ? JSON.stringify(muster) : "" }] });
const reached = (targetX: number, targetY: number) => ({ ...flagOf("HOLD", targetX, targetY), awaitingOrders: { at: 99, x: targetX, y: targetY } });

const setup = () => {
  const state = createState();
  state.me = "me";
  const ws = new FakeWebSocket();
  bind(state, ws);
  return { state, ws };
};

afterEach(() => resetActionMarkers());

// Regression (Run 7, pt-predator/pt-warlord, reviews of #3354): a won march ended on "Reached (x, y)" with no totals.
// A step's result names its target, not its flag, so each step is matched to the flag its start message named.
describe("a march's summary over the real network path", () => {
  it("counts every EXPAND and ATTACK step of the march and reports the totals when it ends", () => {
    const { state, ws } = setup();
    state.tiles.set("4,5", owned(4, 5, { ownershipState: "SETTLED", muster: flagOf("MARCH", 8, 5) }));
    state.tiles.set("5,5", owned(5, 5));
    state.tiles.set("7,5", { x: 7, y: 5, terrain: "LAND", fogged: false, ownerId: "rival", ownershipState: "FRONTIER" });
    const flag = { x: 4, y: 5 };
    expandStep(ws, flag, { x: 5, y: 5 }, { x: 6, y: 5 });
    const attack = attackStart(ws, flag, { x: 6, y: 5 }, { x: 7, y: 5 });
    attackResult(ws, attack, { x: 6, y: 5 }, { x: 7, y: 5 }, true, 300, [{ x: 7, y: 5, ownerId: "me", ownershipState: "FRONTIER" }]);
    expandStep(ws, flag, { x: 7, y: 5 }, { x: 8, y: 5 });
    resetActionMarkers();
    flagUpdate(ws, flag, reached(8, 5));
    expect(labels()).toEqual(["March: +3 tiles, −320 MP · +3 score once garrisoned@8,5"]);
    expect(state.feed[0]).toMatchObject({ title: "March complete", text: "Took (8, 5). +3 tiles · −320 manpower · +3 score once garrisoned", severity: "success" });
  });

  it("doesn't hold up a march whose last claim has landed", () => {
    const { state, ws } = setup();
    state.tiles.set("4,5", owned(4, 5, { ownershipState: "SETTLED", muster: flagOf("MARCH", 6, 5) }));
    const commandId = stepId({ x: 6, y: 5 });
    send(ws, { type: "ACTION_ACCEPTED", commandId, actionType: "EXPAND", origin: { x: 5, y: 5 }, target: { x: 6, y: 5 }, resolvesAt: Date.now(), musterOrigin: { x: 4, y: 5 } });
    claimed(ws, commandId, { x: 5, y: 5 }, { x: 6, y: 5 });
    flagUpdate(ws, { x: 4, y: 5 }, reached(6, 5));
    expect(state.feed[0]).toMatchObject({ text: "Took (6, 5). +1 tile · −10 manpower · +1 score once garrisoned" });
  });

  it("credits two flags marching on the same target only with their own steps", () => {
    const { state, ws } = setup();
    state.tiles.set("4,5", owned(4, 5, { ownershipState: "SETTLED", muster: flagOf("MARCH", 9, 5) }));
    state.tiles.set("4,7", owned(4, 7, { ownershipState: "SETTLED", muster: flagOf("MARCH", 9, 5) }));
    expandStep(ws, { x: 4, y: 5 }, { x: 5, y: 5 }, { x: 6, y: 5 }, 10);
    expandStep(ws, { x: 4, y: 7 }, { x: 5, y: 7 }, { x: 6, y: 7 }, 20);
    expandStep(ws, { x: 4, y: 7 }, { x: 6, y: 7 }, { x: 7, y: 7 }, 20);
    flagUpdate(ws, { x: 4, y: 5 }, reached(9, 5));
    expect(state.feed[0]).toMatchObject({ text: "Took (9, 5). +1 tile · −10 manpower · +1 score once garrisoned" });
    flagUpdate(ws, { x: 4, y: 7 }, reached(9, 5));
    expect(state.feed[0]).toMatchObject({ text: "Took (9, 5). +2 tiles · −40 manpower · +2 score once garrisoned" });
  });

  it("never counts an ADVANCE flag's approach step toward a marching flag", () => {
    const { state, ws } = setup();
    state.tiles.set("4,5", owned(4, 5, { ownershipState: "SETTLED", muster: flagOf("MARCH", 8, 5) }));
    state.tiles.set("20,20", owned(20, 20, { ownershipState: "SETTLED", muster: flagOf("ADVANCE") }));
    // ADVANCE's expandOnly approach steps share the muster-march prefix (muster-advance-fire.ts).
    expandStep(ws, { x: 20, y: 20 }, { x: 21, y: 20 }, { x: 22, y: 20 }, 50);
    expandStep(ws, { x: 4, y: 5 }, { x: 5, y: 5 }, { x: 6, y: 5 }, 10);
    flagUpdate(ws, { x: 4, y: 5 }, reached(8, 5));
    expect(state.feed[0]).toMatchObject({ text: "Took (8, 5). +1 tile · −10 manpower · +1 score once garrisoned" });
  });

  it("never guesses the march of a claim launched from its own flag tile, which names no flag", () => {
    const { state, ws } = setup();
    state.tiles.set("4,5", owned(4, 5, { ownershipState: "SETTLED", muster: flagOf("MARCH", 8, 5) }));
    state.tiles.set("20,20", owned(20, 20, { ownershipState: "SETTLED", muster: flagOf("ADVANCE") }));
    const commandId = stepId({ x: 21, y: 20 });
    const origin = { x: 20, y: 20 };
    const target = { x: 21, y: 20 };
    send(ws, { type: "ACTION_ACCEPTED", commandId, actionType: "EXPAND", origin, target, resolvesAt: later() });
    flagUpdate(ws, origin, undefined); // disbanded before its claim lands
    claimed(ws, commandId, origin, target);
    flagUpdate(ws, { x: 4, y: 5 }, reached(8, 5));
    expect(state.feed[0]).toMatchObject({ text: "Took (8, 5)." });
  });

  it("drops a step resolving after its march was cancelled instead of crediting another flag", () => {
    const { state, ws } = setup();
    state.tiles.set("4,5", owned(4, 5, { ownershipState: "SETTLED", muster: flagOf("MARCH", 8, 5) }));
    state.tiles.set("4,9", owned(4, 9, { ownershipState: "SETTLED", muster: flagOf("MARCH", 8, 9) }));
    const commandId = stepId({ x: 6, y: 5 });
    send(ws, { type: "ACTION_ACCEPTED", commandId, actionType: "EXPAND", origin: { x: 5, y: 5 }, target: { x: 6, y: 5 }, resolvesAt: later(), transitEndsAt: later(), musterOrigin: { x: 4, y: 5 } });
    flagUpdate(ws, { x: 4, y: 5 }, flagOf("HOLD", 8, 5)); // the player cancels the march
    claimed(ws, commandId, { x: 5, y: 5 }, { x: 6, y: 5 });
    flagUpdate(ws, { x: 4, y: 9 }, reached(8, 9));
    expect(state.feed[0]).toMatchObject({ text: "Took (8, 9)." });
  });

  it("reports the flag lost when the march's own failed strike from the flag tile hands it over", () => {
    const { state, ws } = setup();
    state.tiles.set("4,5", owned(4, 5, { ownershipState: "SETTLED", muster: flagOf("MARCH", 8, 5) }));
    state.tiles.set("5,5", { x: 5, y: 5, terrain: "LAND", fogged: false, ownerId: "rival", ownershipState: "SETTLED" });
    const flag = { x: 4, y: 5 };
    const attack = attackStart(ws, flag, flag, { x: 5, y: 5 });
    attackResult(ws, attack, flag, { x: 5, y: 5 }, false, 200, [{ x: 4, y: 5, ownerId: "rival", ownershipState: "FRONTIER" }]);
    flagUpdate(ws, flag, undefined, "rival");
    expect(state.captureAlert).toMatchObject({ title: "Lost your flag at (4, 5)", tone: "warn" });
    expect(state.feed[0]).toMatchObject({ text: "Its march on (8, 5) is over. +0 tiles · 1 tile lost · −200 manpower" });
  });
});
