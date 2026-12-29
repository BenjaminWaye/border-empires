import { PERSONAL_ACTIVITY_WINDOW_MS } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";

import { BARBARIAN_PLAYER_ID } from "../ai/system-job-barbarian-planner.js";
import { createRuntimeActivityLogs } from "./runtime-activity-logs.js";

// Regression: barbarian walks logged every step onto neutral land (but never
// the release behind them), ~47k entries/day against a 50k cap, which both
// inflated the barbarian's territory momentum and evicted player history.
describe("createRuntimeActivityLogs territory flips", () => {
  it("drops barbarian roaming over neutral land but keeps flips involving players", () => {
    const logs = createRuntimeActivityLogs(() => 1_000);
    const base = { x: 1, y: 1, at: 1_000 };
    logs.recordTileFlip({ ...base, tileId: "t-1", fromOwner: undefined, toOwner: BARBARIAN_PLAYER_ID });
    logs.recordTileFlip({ ...base, tileId: "t-2", fromOwner: BARBARIAN_PLAYER_ID, toOwner: undefined });
    logs.recordTileFlip({ ...base, tileId: "t-3", fromOwner: "p1", toOwner: BARBARIAN_PLAYER_ID });
    logs.recordTileFlip({ ...base, tileId: "t-4", fromOwner: BARBARIAN_PLAYER_ID, toOwner: "p1" });
    logs.recordTileFlip({ ...base, tileId: "t-5", fromOwner: undefined, toOwner: "p1" });
    expect(logs.gauges().territory.entryCount).toBe(3);
  });
});

describe("createRuntimeActivityLogs military builds", () => {
  const completed = (structureType: string, playerId = "p1", at = 1_000) => ({
    id: `building:${structureType}:${at}`,
    kind: "BUILDING_COMPLETED" as const,
    playerId,
    occurredAt: at,
    x: 1,
    y: 1,
    structureType
  });

  it("counts finished forts and siege works, not economic buildings", () => {
    const logs = createRuntimeActivityLogs(() => 1_000);
    for (const type of ["PALISADE", "FORT", "TITANIUM_BASTION", "SIEGE_BATTERY", "DREAD_TOWER", "MANUFACTORY", "OBSERVATORY", "RELAY_BEACON"]) {
      logs.recordPersonalImpact(completed(type));
    }
    expect(logs.gauges().militaryBuild.entryCount).toBe(5);
    // Every completion still reaches the personal timeline as before.
    expect(logs.gauges().personalImpact.entryCount).toBe(8);
  });

  it("names the day's top military builder on the dashboard snapshot and keeps it across a restart", () => {
    const before = createRuntimeActivityLogs(() => 1_000);
    before.recordPersonalImpact(completed("FORT", "p1"));
    before.recordPersonalImpact(completed("SIEGE_TOWER", "p2"));
    before.recordPersonalImpact(completed("PALISADE", "p2"));
    before.recordPersonalImpact(completed("FORT", BARBARIAN_PLAYER_ID));
    const after = createRuntimeActivityLogs(() => 2_000);
    after.restore(before.export());
    expect(after.exportDashboardSnapshot(new Map(), new Map()).topMilitaryBuilder24h).toEqual({
      builderId: "p2",
      built: 2,
      fortifications: 1,
      siegeWorks: 1
    });
  });
});

// Regression (fast playtest run 7, pt-oldphone): a player who came back at the same hour each day never saw the
// march they won minutes after leaving. Their own timeline keeps it; the "last 24h" figures still don't.
describe("activity older than a day", () => {
  const HOUR = 60 * 60_000;
  it("stays in the player's own timeline and out of the 24h figures", () => {
    let now = 100 * HOUR;
    const logs = createRuntimeActivityLogs(() => now);
    logs.recordTileFlip({ tileId: "1,1", x: 1, y: 1, fromOwner: "p2", toOwner: "p1", at: now });
    logs.recordCombatManpowerLoss({ attackerId: "p1", defenderId: "p2", attackerWon: true, manpowerLoss: 90, x: 1, y: 1, at: now, pillagedGold: 0, defenderGoldLoss: 0, targetWasSettled: true });
    now += 25 * HOUR;
    const timeline = logs.personalTimeline("p1", now - PERSONAL_ACTIVITY_WINDOW_MS, now);
    expect(timeline.summary.tilesClaimed).toBe(1);
    expect(timeline.truncated).toBe(false);
    expect(logs.topCaptorOf("p2")).toBeUndefined();
    expect(logs.lostTilesOf("p2")).toEqual([]);
    expect(logs.exportDashboardSnapshot(new Map(), new Map())).toMatchObject({ manpowerLost24h: 0, biggestBattle24h: null });
    now += 12 * HOUR;
    logs.exportDashboardSnapshot(new Map(), new Map());
    expect(logs.gauges().territory.entryCount).toBe(0);
  });
});
