import type { PlayerGrowthDelta } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";

import { computePlayerGrowth, buildEconomyBoom, buildManpowerSurge, GROWTH_BASELINE_ROLL_INTERVAL_MS } from "./player-growth.js";
import { InMemoryPlayerGrowthBaselineStore } from "../player-growth-baseline-store/player-growth-baseline-store.js";

const nameFor = (id: string): string => `Name(${id})`;

const player = (overrides: Partial<{ id: string; incomePerMinute: number; manpowerCap: number }> = {}) => ({
  id: "p1",
  name: "Alice",
  tiles: 10,
  incomePerMinute: 5,
  techs: 1,
  manpowerCap: 1000,
  score: 100,
  rank: 1,
  ...overrides
});

describe("computePlayerGrowth", () => {
  it("returns no delta and seeds a baseline the first time a player is seen", async () => {
    const store = new InMemoryPlayerGrowthBaselineStore();
    const deltas = await computePlayerGrowth(store, [player()], nameFor, 1_000);
    expect(deltas).toEqual([]);
    expect(await store.get("p1")).toEqual({ playerId: "p1", incomePerMinute: 5, manpowerCap: 1000, recordedAt: 1_000 });
  });

  it("diffs against the stored baseline without rolling it forward before 24h has passed", async () => {
    const store = new InMemoryPlayerGrowthBaselineStore();
    await store.set({ playerId: "p1", incomePerMinute: 4, manpowerCap: 900, recordedAt: 0 });
    const almostADayLater = GROWTH_BASELINE_ROLL_INTERVAL_MS - 1;
    const deltas = await computePlayerGrowth(store, [player({ incomePerMinute: 5, manpowerCap: 1000 })], nameFor, almostADayLater);
    expect(deltas).toEqual([
      { playerId: "p1", playerName: "Name(p1)", incomePerMinute: 5, incomePerMinuteDelta: 1, manpowerCap: 1000, manpowerCapDelta: 100, baselineAt: 0 }
    ]);
    // Still diffing against the original baseline -- not rolled forward yet.
    expect(await store.get("p1")).toEqual({ playerId: "p1", incomePerMinute: 4, manpowerCap: 900, recordedAt: 0 });
  });

  it("rolls the baseline forward to today's values once 24h has passed, using the pre-roll baseline for this response's delta", async () => {
    const store = new InMemoryPlayerGrowthBaselineStore();
    await store.set({ playerId: "p1", incomePerMinute: 4, manpowerCap: 900, recordedAt: 0 });
    const deltas = await computePlayerGrowth(store, [player({ incomePerMinute: 5, manpowerCap: 1000 })], nameFor, GROWTH_BASELINE_ROLL_INTERVAL_MS);
    expect(deltas[0]!.incomePerMinuteDelta).toBe(1);
    expect(await store.get("p1")).toEqual({ playerId: "p1", incomePerMinute: 5, manpowerCap: 1000, recordedAt: GROWTH_BASELINE_ROLL_INTERVAL_MS });
  });
});

describe("buildEconomyBoom", () => {
  it("narrates the player with the largest positive income growth, converted to gold per day", () => {
    const event = buildEconomyBoom([
      { playerId: "p1", playerName: "Alice", incomePerMinute: 5, incomePerMinuteDelta: 0.1, manpowerCap: 1000, manpowerCapDelta: 0, baselineAt: 0 }
    ]);
    expect(event).toEqual({
      type: "ECONOMY_BOOM",
      headline: "Economy Boom",
      text: "Alice's treasury is swelling — coin income is up 144 a day since yesterday.",
      significance: 48, // normalizeSignificance(144, SIGNIFICANCE_SCALE.goldPerDay=300)
      players: ["Alice"]
    });
  });

  it("returns nothing when nobody's income actually grew", () => {
    expect(
      buildEconomyBoom([{ playerId: "p1", playerName: "Alice", incomePerMinute: 5, incomePerMinuteDelta: -0.1, manpowerCap: 1000, manpowerCapDelta: 0, baselineAt: 0 }])
    ).toBeUndefined();
    expect(buildEconomyBoom([])).toBeUndefined();
  });
});

describe("buildManpowerSurge", () => {
  const grower = (overrides: Partial<PlayerGrowthDelta>): PlayerGrowthDelta => ({
    playerId: "p1", playerName: "Alice", incomePerMinute: 5, incomePerMinuteDelta: 0, manpowerCap: 1200, manpowerCapDelta: 320, baselineAt: 0, ...overrides
  });

  it("narrates manpower growing out of step with coin income, without claiming an army was raised", () => {
    // Cap 880 -> 1,200 is +36%; income 4.8 -> 5 is +4%.
    const event = buildManpowerSurge([grower({ incomePerMinuteDelta: 0.2 })]);
    expect(event).toEqual({
      type: "MANPOWER_SURGE",
      headline: "Manpower Surge",
      text: "Alice is putting manpower before coin — their manpower cap is up 36% (+320) since yesterday, while coin income rose only 4%.",
      significance: 6, // normalizeSignificance(320, SIGNIFICANCE_SCALE.manpowerCapDelta=5000)
      players: ["Alice"]
    });
  });

  // Regression (owner, 2026-12-14): "Wayepoint is raising an army" fired for
  // the biggest raw cap gain even when coin grew just as fast -- plain growth.
  it("stays quiet when coin income grew in step with manpower", () => {
    expect(buildManpowerSurge([grower({ incomePerMinute: 5, incomePerMinuteDelta: 1.3 })])).toBeUndefined();
  });

  it("picks the most lopsided grower over the biggest raw gain", () => {
    const balanced = grower({ playerId: "big", playerName: "Big", manpowerCap: 6000, manpowerCapDelta: 2000, incomePerMinute: 30, incomePerMinuteDelta: 8 });
    const lopsided = grower({ playerId: "war", playerName: "Warlike", manpowerCap: 1500, manpowerCapDelta: 500, incomePerMinute: 5, incomePerMinuteDelta: -0.5 });
    const event = buildManpowerSurge([balanced, lopsided]);
    expect(event?.players).toEqual(["Warlike"]);
    expect(event?.text).toBe("Warlike is putting manpower before coin — their manpower cap is up 50% (+500) since yesterday, while coin income fell 9%.");
  });

  // Review-found: a collapsing treasury (towns or trade lost) inflated the
  // tilt without limit and read as a choice of soldiers over coin.
  it("does not credit a falling income as a choice of manpower", () => {
    const collapsing = grower({ playerId: "fall", playerName: "Falling", manpowerCap: 1250, manpowerCapDelta: 250, incomePerMinute: 6, incomePerMinuteDelta: -4 });
    const builder = grower({ playerId: "war", playerName: "Warlike", manpowerCap: 1500, manpowerCapDelta: 500, incomePerMinute: 10.5, incomePerMinuteDelta: 0.5 });
    expect(buildManpowerSurge([collapsing])).toBeUndefined();
    expect(buildManpowerSurge([collapsing, builder])?.players).toEqual(["Warlike"]);
  });

  it("says income held flat when it did not move", () => {
    expect(buildManpowerSurge([grower({})])?.text).toContain("while coin income held flat.");
  });

  it("returns nothing for a cap that shrank, a gain too small to be news, or no baseline income", () => {
    expect(buildManpowerSurge([grower({ manpowerCap: 900, manpowerCapDelta: -100 })])).toBeUndefined();
    expect(buildManpowerSurge([grower({ manpowerCap: 300, manpowerCapDelta: 150 })])).toBeUndefined();
    expect(buildManpowerSurge([grower({ incomePerMinute: 1, incomePerMinuteDelta: 1 })])).toBeUndefined();
    expect(buildManpowerSurge([])).toBeUndefined();
  });
});
