import { REGIMENTS_MESSAGE_TYPE, WORLD_WIDTH, type RegimentBattleReport, type RegimentState } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { REGIMENT_BATTLE_MARKER_MS, regimentColumnLabel, regimentMarchColumns, regimentMarchPosition, shownRegimentBattles } from "./client-regiments-map.js";
import { regimentMarch3DCompanies } from "./client-regiments-map-3d.js";

const marching = (id: string, over: Partial<RegimentState> = {}): RegimentState => ({
  id, homeX: 10, homeY: 10, size: 100, status: "MARCHING", targetX: 20, targetY: 10, departedAt: 0, arrivesAt: 10_000, ...over
});

const battle = (id: string, at: number, won = true): RegimentBattleReport => ({
  id, at, x: 5, y: 6, side: "ATTACKER", won, rounds: 3, attackerStart: 200, attackerLoss: 40, defenderStart: 150, defenderLoss: 90, militia: 50, regiments: 1, regimentsLost: 0
} as RegimentBattleReport);

afterEach(() => resetClientRegiments());

describe("regimentMarchPosition", () => {
  it("interpolates along the straight road by time", () => {
    expect(regimentMarchPosition({ homeX: 10, homeY: 10, targetX: 20, targetY: 10, departedAt: 0, arrivesAt: 10_000 }, 2_500)).toMatchObject({ x: 12.5, y: 10, dirX: 1, dirY: 0, progress: 0.25 });
  });

  it("clamps before departure and after arrival", () => {
    const road = { homeX: 0, homeY: 0, targetX: 0, targetY: 4, departedAt: 1_000, arrivesAt: 2_000 };
    expect(regimentMarchPosition(road, 0)).toMatchObject({ x: 0, y: 0, progress: 0 });
    expect(regimentMarchPosition(road, 5_000)).toMatchObject({ x: 0, y: 4, progress: 1 });
  });

  it("takes the short way over the world seam", () => {
    const pose = regimentMarchPosition({ homeX: WORLD_WIDTH - 2, homeY: 0, targetX: 2, targetY: 0, departedAt: 0, arrivesAt: 4_000 }, 2_000);
    expect(pose.x).toBe(WORLD_WIDTH);
    expect(pose.dirX).toBe(1);
  });
});

describe("regimentMarchColumns", () => {
  it("shows only regiments still marching", () => {
    const columns = regimentMarchColumns([
      marching("a"),
      marching("arrived", { arrivesAt: 4_000 }),
      { id: "home", homeX: 1, homeY: 1, size: 100, status: "STATIONED" },
      { id: "training", homeX: 1, homeY: 1, size: 100, status: "TRAINING", readyAt: 9_000 }
    ], 5_000);
    expect(columns).toHaveLength(1);
    expect(columns[0]).toMatchObject({ x: 15, y: 10, endX: 20, count: 1, strength: 100, etaMs: 5_000 });
  });

  it("groups regiments on the same road arriving together, with their summed strength", () => {
    const columns = regimentMarchColumns([
      marching("a", { size: 64 }),
      marching("b", { arrivesAt: 12_000 }),
      marching("later", { departedAt: 20_000, arrivesAt: 30_000 }),
      marching("elsewhere", { targetX: 10, targetY: 20 })
    ], 5_000);
    expect(columns.map((c) => [c.count, c.strength])).toEqual([[2, 164], [1, 100], [1, 100]]);
    expect(columns[0]!.etaMs).toBe(7_000);
  });

  it("reads a road that ends at home as walking home even without the returning flag", () => {
    const [column] = regimentMarchColumns([marching("r", { targetX: 10, targetY: 10 })], 5_000);
    expect(column?.returning).toBe(true);
  });

  it("puts a regiment walking home at its home: the push doesn't say which flag it left", () => {
    const [column] = regimentMarchColumns([marching("r", { targetX: 10, targetY: 10, returning: true })], 5_000);
    expect(column).toMatchObject({ x: 10, y: 10, returning: true, etaMs: 5_000 });
  });
});

describe("shownRegimentBattles", () => {
  it("keeps battles only for a short while after the fight, newest first, fading", () => {
    const now = 1_000_000;
    const shown = shownRegimentBattles([battle("old", now - REGIMENT_BATTLE_MARKER_MS - 1), battle("half", now - REGIMENT_BATTLE_MARKER_MS / 2, false), battle("fresh", now)], now);
    expect(shown.map((s) => s.battle.id)).toEqual(["fresh", "half"]);
    expect(shown.map((s) => s.fade)).toEqual([1, 0.5]);
  });

  it("tolerates a little clock skew but not a far-future stamp", () => {
    expect(shownRegimentBattles([battle("skew", 5_000), battle("future", 60_000)], 0).map((s) => s.battle.id)).toEqual(["skew"]);
  });
});

describe("regimentColumnLabel", () => {
  it("names the count only when several share the road", () => {
    expect(regimentColumnLabel({ count: 1, strength: 100, returning: false }, "45s")).toBe("100 · 45s");
    expect(regimentColumnLabel({ count: 2, strength: 164, returning: true }, "1m 05s")).toBe("2× · ↩ · 164 · 1m 05s");
  });
});

describe("regimentMarch3DCompanies", () => {
  it("is empty with the feature off (no push)", () => {
    expect(regimentMarch3DCompanies(0)).toEqual([]);
  });

  it("times each outbound column on the local clock and leaves out regiments walking home", () => {
    // Server clock runs 1s ahead of local.
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 5_000, regiments: [marching("a"), marching("r", { targetX: 10, targetY: 10, returning: true })] }, 4_000);
    expect(regimentMarch3DCompanies(4_000)).toEqual([{ fromX: 10, fromY: 10, toX: 20, toY: 10, startAt: -1_000, arriveAt: 9_000 }]);
  });

  it("walks a regiment home from the flag it left, when the push says where that was", () => {
    const [column] = regimentMarchColumns([marching("r", { targetX: 10, targetY: 10, returning: true, fromX: 20, fromY: 10 })], 5_000);
    expect(column).toMatchObject({ fromX: 20, fromY: 10, returning: true, standing: false });
    expect(column!.x).toBeGreaterThan(10);
    expect(column!.x).toBeLessThan(20);
  });
});
