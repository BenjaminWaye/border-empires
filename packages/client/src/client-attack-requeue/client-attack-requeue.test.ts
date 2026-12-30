import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { musterAvailableAt } from "../client-muster-transit/client-muster-transit.js";
import { MAX_REQUEUES, requeueUnfundedAttack } from "./client-attack-requeue.js";

// Fast playtest run 4 (pt-predator, pt-warlord): the flag's own orders spent its manpower while the company of a
// direct attack walked to the front, and the attack was dropped with "Attack blocked: needs 15 manpower".
const refusedAttack = (x: number) => {
  const state = createInitialState();
  state.me = "me";
  state.tiles.set("5,5", { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 2, mode: "ADVANCE", updatedAt: 0 } });
  state.actionInFlight = true;
  state.actionTargetKey = `${x},5`;
  state.actionCurrent = { x, y: 5, retries: 0, actionType: "ATTACK", commandId: "c-1", clientSeq: 1 };
  state.queuedTargetKeys.add(`${x},5`);
  state.musterTransitByCommand.set("c-1", { musterX: 5, musterY: 5, marchToX: x - 1, marchToY: 5, targetX: x, targetY: 5, transitStartAt: 0, transitEndsAt: 1, manpower: 15 });
  return state;
};
const makeDeps = () => ({
  keyFor: (x: number, y: number) => `${x},${y}`,
  sendGameMessage: vi.fn(),
  pushFeed: vi.fn(),
  clearOptimisticTileState: vi.fn(),
  clearLateFrontierAck: vi.fn(),
  processActionQueue: vi.fn(),
  renderHud: vi.fn()
});

describe("requeueUnfundedAttack", () => {
  it("puts the attack back on its flag and frees the action slot", () => {
    const state = refusedAttack(8);
    const deps = makeDeps();
    expect(requeueUnfundedAttack(state, "INSUFFICIENT_MUSTER", deps, 1_000)).toBe(true);
    expect(state.pendingMusterAttacks).toEqual([{ targetX: 8, targetY: 5, fromX: 7, fromY: 5, musterTileKey: "5,5", queuedAt: 1_000 }]);
    expect(state.actionInFlight).toBe(false);
    expect(state.actionCurrent).toBeUndefined();
    expect(state.musterTransitByCommand.size).toBe(0);
    expect(state.queuedTargetKeys.has("8,5")).toBe(false);
    expect(deps.sendGameMessage).toHaveBeenCalledWith({ type: "WATCH_MUSTER", x: 5, y: 5 });
  });

  it("does not send it again before one of the flag's own fights is over (fast playtest run 14, pt-warlord)", () => {
    const state = refusedAttack(12);
    const flag = state.tiles.get("5,5")!;
    flag.muster = { ...flag.muster!, amount: 98, mode: "MARCH", inFlight: true, inFlightCount: 3 };
    expect(musterAvailableAt(state, flag)).toBe(83);
    expect(requeueUnfundedAttack(state, "INSUFFICIENT_MUSTER", makeDeps())).toBe(true);
    expect(musterAvailableAt(state, flag)).toBe(14);
    flag.muster = { ...flag.muster!, inFlightCount: 2 };
    expect(musterAvailableAt(state, flag)).toBe(98);
  });

  it("gives up after a few refusals in a row, so the reason is shown", () => {
    const deps = makeDeps();
    for (let i = 0; i < MAX_REQUEUES; i += 1) expect(requeueUnfundedAttack(refusedAttack(9), "INSUFFICIENT_MUSTER", deps, 2_000)).toBe(true);
    expect(requeueUnfundedAttack(refusedAttack(9), "INSUFFICIENT_MUSTER", deps, 2_000)).toBe(false);
  });

  it("leaves the order in the slot alone when a late refusal names an earlier one", () => {
    const state = refusedAttack(11);
    expect(requeueUnfundedAttack(state, "INSUFFICIENT_MUSTER", { ...makeDeps(), refusedCommandId: "c-0" }, 1_000)).toBe(false);
    expect(state.pendingMusterAttacks).toEqual([]);
    expect(requeueUnfundedAttack(state, "INSUFFICIENT_MUSTER", { ...makeDeps(), refusedCommandId: "c-1" }, 1_000)).toBe(true);
  });

  // Playtest 2026-12-29 (pt-predator): "Action failed · Attack blocked: needs 15 manpower mustered on a flag" three
  // times, for a region attack's own tiles: several were out, and only the one in the action slot went back to waiting.
  it("puts back an attack that already left the action slot, and leaves the one in it alone", () => {
    const state = refusedAttack(14);
    state.musterTransitByCommand.set("c-0", { musterX: 5, musterY: 5, marchToX: 12, marchToY: 5, targetX: 13, targetY: 5, transitStartAt: 0, transitEndsAt: 1, manpower: 15 });
    expect(requeueUnfundedAttack(state, "INSUFFICIENT_MUSTER", { ...makeDeps(), refusedCommandId: "c-0" }, 1_000)).toBe(true);
    expect(state.pendingMusterAttacks).toMatchObject([{ targetX: 13, targetY: 5, fromX: 12, musterTileKey: "5,5" }]);
    expect(state.actionCurrent?.commandId).toBe("c-1");
    expect([...state.musterTransitByCommand.keys()]).toEqual(["c-1"]);
  });

  it("leaves other refusals, and a flag that is gone, to the usual message", () => {
    const deps = makeDeps();
    expect(requeueUnfundedAttack(refusedAttack(10), "LOCKED", deps)).toBe(false);
    const lost = refusedAttack(10);
    lost.tiles.clear();
    expect(requeueUnfundedAttack(lost, "INSUFFICIENT_MUSTER", deps)).toBe(false);
    expect(lost.actionInFlight).toBe(true);
  });
});
