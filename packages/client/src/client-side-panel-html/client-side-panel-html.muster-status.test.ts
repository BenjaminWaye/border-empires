import { describe, expect, it } from "vitest";
import { trackerNeeds } from "../client-hud-v2/client-hud-v2-tracker.js";
import { musterFightIsClaim, musterStatusText } from "./client-side-panel-html.js";

const flag = { mode: "ADVANCE" as const, amount: 30, x: 5, y: 6 };

describe("musterStatusText unfundable target", () => {
  it("tells the player which tile is being skipped and why", () => {
    const text = musterStatusText({ ...flag, inFlight: true, fightX: 9, fightY: 9, unfundableTarget: { x: 7, y: 8, required: 960 } });
    expect(text).toBe("Fighting at (9, 9). Skipping (7, 8): needs 960 manpower, more than this flag can hold — use Grow Flag.");
    const onOrders = musterStatusText({ ...flag, focus: "TOWNS", inFlight: true, fightX: 9, fightY: 9, unfundableTarget: { x: 7, y: 8, required: 960 } });
    expect(onOrders).toBe("Fighting at (9, 9). Skipping (7, 8): needs 960 manpower, more than this flag may hold for its orders.");
  });

  // Review of the flag-orders PR: a Hold the border flag always read "Holding N manpower", even mid-fight.
  it("reports a Hold the border flag's fight, and its plain state", () => {
    expect(musterStatusText({ ...flag, mode: "HOLD", focus: "BORDER", inFlight: true, fightX: 9, fightY: 9 })).toBe("Fighting at (9, 9).");
    expect(musterStatusText({ ...flag, mode: "HOLD", focus: "BORDER" })).toBe("Holding the border with 30 manpower.");
    // Its search's cooldown with nothing in reach is its normal state, not "No target within range — retrying".
    expect(musterStatusText({ ...flag, mode: "HOLD", focus: "BORDER", noTargetInRange: true, nextActionAt: Date.now() + 5_000 })).toBe("Holding the border with 30 manpower.");
    expect(musterStatusText({ ...flag, mode: "HOLD" })).toBe("Holding 30 manpower at (5, 6).");
  });

  // UI review: a Take towns flag read "Advancing 30 manpower — scouting for a target".
  it("says what a flag on Take towns or Inflict losses is after", () => {
    expect(musterStatusText({ ...flag, focus: "TOWNS" })).toBe("Pushing toward enemy towns with 30 manpower.");
    expect(musterStatusText({ ...flag, focus: "LOSSES" })).toBe("Hunting its target House with 30 manpower.");
  });

  it("is unchanged when nothing is being skipped", () => {
    expect(musterStatusText({ ...flag, inFlight: true, fightX: 9, fightY: 9 })).toBe("Fighting at (9, 9).");
  });
});

// First-15 round 2 (Priya): a march whose next step was being fought over read "No target within range".
describe("march waiting on a fight", () => {
  // Fast playtest run 15 (pt-warlord): "No target within range" seconds after a march order.
  it("says a march is being planned, never that it has no target", () => {
    const now = Date.now();
    expect(musterStatusText({ ...flag, mode: "MARCH", targetX: 570, targetY: 288, nextActionAt: now + 2_000, noTargetInRange: true }, now)).toBe("Planning the march to (570, 288) — 2s.");
  });

  it("names the fight it is waiting for", () => {
    const now = Date.now();
    const text = musterStatusText({ ...flag, mode: "MARCH", targetX: 570, targetY: 288, nextActionAt: now + 12_000, blockedByFight: { x: 557, y: 301 } }, now);
    expect(text).toBe("Waiting for the fight at (557, 301) — 12s.");
  });
});

// Fast playtest run 15: a march said "stalled, no target in range" between steps and "Fighting nearby" over empty land.
describe("march between steps", () => {
  const march = { ...flag, mode: "MARCH" as const, targetX: 42, targetY: 264, noTargetInRange: true };
  it("is on its way, not stalled or fighting", () => {
    const now = Date.now();
    expect(musterStatusText({ ...march, nextActionAt: now + 5_000 }, now)).toBe("Planning the march to (42, 264) — 5s.");
    expect(musterStatusText({ ...march, inFlight: true })).toBe("Marching toward (42, 264).");
    expect(trackerNeeds({ afcReady: 0, manpowerCap: 1200, flags: [march] })).toEqual([]);
  });
  it("still lists an idle Take towns flag, and says what it lacks", () => {
    expect(trackerNeeds({ afcReady: 0, manpowerCap: 1200, flags: [{ ...flag, focus: "TOWNS", noTargetInRange: true }] })).toMatchObject([{ sub: "No enemy town in range" }]);
  });
});

describe("march that stopped for want of a route", () => {
  it("says why the flag is back on Hold", () => {
    expect(musterStatusText({ ...flag, mode: "HOLD", amount: 519, marchStopped: { x: 410, y: 300, at: 0 } })).toBe(
      "Holding 519 manpower. No route to (410, 300)."
    );
  });
});

describe("flag awaiting orders", () => {
  it("says the flag is waiting and still holding manpower", () => {
    expect(musterStatusText({ ...flag, mode: "HOLD", amount: 80.6, awaitingOrders: { at: 0, x: 7, y: 6 } })).toBe(
      "Awaiting orders. Holding 80 manpower."
    );
    expect(musterStatusText({ ...flag, mode: "HOLD", amount: 80.6, awaitingOrders: { at: 0, x: 7, y: 6 }, rival: "House Hollowmere, 9 tiles north of your border" })).toBe(
      "Awaiting orders. Holding 80 manpower. Nearest rival: House Hollowmere, 9 tiles north of your border."
    );
  });
});

// 2026-11-12 playtest (pt-predator): a MARCH walking down an empty beach read
// "Fighting at (534, 109)" because the server reports its neutral claim
// through the same fightX/fightY as an attack.
describe("march claim status", () => {
  const tiles = new Map<string, { ownerId?: string; fogged?: boolean }>([
    ["1,1", {}],
    ["2,2", { ownerId: "rival" }],
    ["3,3", { ownerId: "me" }],
    ["4,4", { fogged: true }]
  ]);
  const tileAt = (x: number, y: number) => tiles.get(`${x},${y}`);
  const flag = { mode: "MARCH" as const, amount: 100, x: 0, y: 0, inFlight: true };

  it("calls a neutral (or just-claimed) step a claim and an enemy or unseen one a fight", () => {
    expect(musterFightIsClaim({ inFlight: true, fightX: 1, fightY: 1 }, "me", tileAt)).toBe(true);
    expect(musterFightIsClaim({ inFlight: true, fightX: 3, fightY: 3 }, "me", tileAt)).toBe(true);
    expect(musterFightIsClaim({ inFlight: true, fightX: 2, fightY: 2 }, "me", tileAt)).toBe(false);
    expect(musterFightIsClaim({ inFlight: true, fightX: 4, fightY: 4 }, "me", tileAt)).toBe(false);
    expect(musterFightIsClaim({ inFlight: true, fightX: 9, fightY: 9 }, "me", tileAt)).toBe(false);
    expect(musterFightIsClaim({ inFlight: false, fightX: 1, fightY: 1 }, "me", tileAt)).toBe(false);
  });

  it("renders Claiming instead of Fighting", () => {
    expect(musterStatusText({ ...flag, fightX: 1, fightY: 1, fightClaim: true })).toBe("Claiming (1, 1).");
    expect(musterStatusText({ ...flag, fightX: 1, fightY: 1, fightClaim: true, inFlightCount: 3 })).toBe("Claiming (1, 1) (3 actions active).");
    expect(musterStatusText({ ...flag, fightX: 2, fightY: 2 })).toBe("Fighting at (2, 2).");
  });
});
