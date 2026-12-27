import { describe, expect, it } from "vitest";
import { explainActionFailureFromServer } from "../client-player-actions.js";
import type { Tile } from "../client-types.js";
import { blockedAttackFillNote, type BlockedFillState } from "./client-muster-blocked-fill.js";

// Playtest Run 7 (PR 6): "Needs 120 mustered" blocked an attack while the pool held thousands, with no word on when
// the flag would have it.
const flagTile = (muster: Partial<NonNullable<Tile["muster"]>> = {}): Tile => ({
  x: 5,
  y: 5,
  terrain: "LAND",
  ownerId: "me",
  muster: { ownerId: "me", amount: 30, mode: "HOLD", updatedAt: 0, ratePerMin: 30, ...muster }
});

const fillState = (flag: Tile, manpower = 5_000): BlockedFillState => ({
  me: "me",
  manpower,
  manpowerCap: manpower,
  tiles: new Map([[`${flag.x},${flag.y}`, flag]]),
  musterTransitByCommand: new Map(),
  dockPairs: [],
  actionCurrent: { x: 6, y: 5, retries: 0, actionType: "ATTACK" }
});

const REFUSAL = "need 120 mustered manpower to launch attack";

describe("a refused attack says when its flag will have enough", () => {
  it("adds the flag's fill time to the blocked message", () => {
    // 90 short at 30/min: 3 minutes.
    expect(explainActionFailureFromServer("INSUFFICIENT_MUSTER", REFUSAL, { musterFill: fillState(flagTile()) }))
      .toBe("Attack blocked: needs 120 manpower mustered on a flag within 10 tiles. Flag fills in ~3m.");
  });

  it("says the flag waits when the pool can't cover the gap", () => {
    expect(blockedAttackFillNote(fillState(flagTile(), 0), 120)).toBe("Flag waits for manpower");
  });

  it("says a stopped or awaiting-orders flag is paused", () => {
    expect(blockedAttackFillNote(fillState(flagTile({ awaitingOrders: { at: 0 }, ratePerMin: 0 })), 120)).toBe("Flag paused: give it orders");
    expect(blockedAttackFillNote(fillState(flagTile({ marchStopped: { x: 30, y: 5, at: 0 }, ratePerMin: 0 })), 120)).toBe("Flag paused: give it orders");
  });

  it("adds nothing without a flag in range", () => {
    const far = { ...flagTile(), x: 40, y: 40 };
    expect(blockedAttackFillNote(fillState(far), 120)).toBe("");
  });
});
