import { afterEach, describe, expect, it } from "vitest";
import { FakeWebSocket, bind, createState } from "../client-network-init-message/client-network-test-harness.js";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";

const labels = (): string[] => pendingActionMarkers().map((m) => `${m.label}@${m.x},${m.y}`);
const send = (ws: FakeWebSocket, msg: Record<string, unknown>): void => ws.emit("message", { data: JSON.stringify(msg) });
const owned = (x: number, y: number, extra: Record<string, unknown> = {}) => ({ x, y, terrain: "LAND", fogged: false, ownerId: "me", ownershipState: "FRONTIER", ...extra });
const marchFlag = (targetX: number, targetY: number) => ({ ownerId: "me", amount: 600, mode: "MARCH", targetX, targetY, updatedAt: 1 });
// The server's id names the target tile, not the flag (territory-automation-command-id.ts).
const stepId = (x: number, y: number, n: number): string => `territory-auto:muster-march:me:${x},${y}:${1000 + n}:${n}`;

afterEach(() => resetActionMarkers());

// Regression (Run 7, pt-predator/pt-warlord, review of #3354): a won march ended on "Reached (x, y)" with no
// totals, and the first fix missed most steps: an EXPAND step gets no COMBAT_START and launches from the march's
// frontier, not the flag tile, so nothing tied its result to the flag.
describe("a march's summary over the real network path", () => {
  it("counts every EXPAND and ATTACK step of the march and reports the totals when it ends", () => {
    const state = createState();
    state.me = "me";
    state.tiles.set("4,5", owned(4, 5, { ownershipState: "SETTLED", muster: marchFlag(8, 5) }));
    state.tiles.set("5,5", owned(5, 5));
    // Another flag marching far away must not take this march's steps.
    state.tiles.set("40,40", owned(40, 40, { ownershipState: "SETTLED", muster: marchFlag(45, 40) }));
    state.tiles.set("7,5", { x: 7, y: 5, terrain: "LAND", fogged: false, ownerId: "rival", ownershipState: "FRONTIER" });
    const ws = new FakeWebSocket();
    bind(state, ws);

    send(ws, { type: "COMBAT_RESULT", commandId: stepId(6, 5, 1), attackType: "EXPAND", attackerWon: true, manpowerDelta: -10,
      origin: { x: 5, y: 5 }, target: { x: 6, y: 5 }, changes: [{ x: 6, y: 5, ownerId: "me", ownershipState: "FRONTIER" }] });
    send(ws, { type: "COMBAT_START", commandId: stepId(7, 5, 2), origin: { x: 6, y: 5 }, target: { x: 7, y: 5 }, musterOrigin: { x: 4, y: 5 }, resolvesAt: Date.now() + 10_000 });
    send(ws, { type: "COMBAT_RESULT", commandId: stepId(7, 5, 2), attackType: "ATTACK", attackerWon: true, manpowerDelta: -300, defenderOwnerId: "rival",
      origin: { x: 6, y: 5 }, target: { x: 7, y: 5 }, changes: [{ x: 7, y: 5, ownerId: "me", ownershipState: "FRONTIER" }] });
    send(ws, { type: "COMBAT_RESULT", commandId: stepId(8, 5, 3), attackType: "EXPAND", attackerWon: true, manpowerDelta: -10,
      origin: { x: 7, y: 5 }, target: { x: 8, y: 5 }, changes: [{ x: 8, y: 5, ownerId: "me", ownershipState: "FRONTIER" }] });
    resetActionMarkers();

    send(ws, { type: "TILE_DELTA_BATCH", commandId: "muster-march-complete:me:4,5:99", tiles: [{
      x: 4, y: 5, ownerId: "me", ownershipState: "SETTLED",
      musterJson: JSON.stringify({ ...marchFlag(8, 5), mode: "HOLD", awaitingOrders: { at: 99, x: 8, y: 5 } })
    }] });

    expect(labels()).toEqual(["March: +3 tiles, −320 MP@8,5"]);
    expect(state.feed[0]).toMatchObject({ title: "March complete", text: "Took (8, 5). +3 tiles · −320 manpower", severity: "success" });
  });
});
