import { describe, expect, it } from "vitest";

import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";

import { buildSnapshotTileDetail } from "./tile-detail-snapshot.js";

// fallbackTownGoldPerMinute's flat-Manufactory-bonus regression test, kept in
// a dedicated file rather than added to tile-detail-snapshot.test.ts, which
// is already at the repo's 500-line soft cap.
describe("buildSnapshotTileDetail — Manufactory flat gold bonus", () => {
  // Regression: fallbackTownGoldPerMinute (tile-detail-snapshot.ts's own
  // recompute, used whenever the snapshot's townJson lacks goldPerMinute)
  // duplicated apps/simulation/src/player-update-economy.ts's authoritative
  // townGoldPerMinuteForPlayer but dropped its trailing
  // "+ MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN * manufactoryCount" term — each
  // active Manufactory' flat +1 gold/day-per-copy bonus (separate from its %
  // production multiplier) silently never reached this gateway-served
  // tile-detail path, same bug as live-town-summary.ts's own formula.
  it("includes each active Manufactory' flat gold/min bonus in the backfilled goldPerMinute", () => {
    const snapshot: PlayerSubscriptionSnapshot = {
      playerId: "player-1",
      tiles: [
        {
          x: 241,
          y: 150,
          terrain: "LAND",
          ownerId: "player-1",
          ownershipState: "SETTLED",
          townJson: JSON.stringify({
            name: "Velorreach",
            type: "MARKET",
            populationTier: "TOWN",
            baseGoldPerMinute: 2,
            supportCurrent: 5,
            supportMax: 5,
            // goldPerMinute / cap intentionally absent — this is the bug shape.
            isFed: true,
            population: 20671,
            maxPopulation: 10_000_000,
            connectedTownCount: 0,
            connectedTownBonus: 0
          }),
          townType: "MARKET",
          townPopulationTier: "TOWN"
        },
        // Five neighbor settled tiles so supportSummary reads 5/5; one hosts
        // an active Manufactory (still counts toward the support ring).
        { x: 240, y: 149, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructureJson: JSON.stringify({ type: "MANUFACTORY", status: "active" }) },
        { x: 241, y: 149, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" },
        { x: 242, y: 149, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" },
        { x: 240, y: 150, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" },
        { x: 242, y: 150, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "FARM" }
      ]
    };

    const detail = buildSnapshotTileDetail(snapshot, "player-1", 241, 150);
    const town = detail?.townJson ? (JSON.parse(detail.townJson as string) as Record<string, unknown>) : undefined;
    expect(town).toBeDefined();
    // TOWN_BASE_GOLD_PER_MIN(2/288) * supportRatio(1) * tierMult(1) *
    // (1+connectedBonus=1) * manufactoryGoldProductionMultiplier(1, false)=1.10
    // + MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN(8/1440) * 1 = 0.013194.
    expect(town?.goldPerMinute).toBeCloseTo(0.013194, 5);
  });

  // The client projects what further Manufactories add from the coin sent here and this flag; without it, coin
  // counted at 35% per Manufactory was read as 10% (review of #3391).
  it("says a Clearing House is counted in the coin it sends", () => {
    const settled = { terrain: "LAND" as const, ownerId: "player-1", ownershipState: "SETTLED" as const };
    const townFor = (extra: { economicStructureJson?: string }): Record<string, unknown> => {
      const snapshot: PlayerSubscriptionSnapshot = {
        playerId: "player-1",
        tiles: [
          { x: 241, y: 150, ...settled, townType: "MARKET", townPopulationTier: "TOWN",
            townJson: JSON.stringify({ name: "Velorreach", type: "MARKET", populationTier: "TOWN", isFed: true, population: 20671, maxPopulation: 10_000_000 }) },
          { x: 240, y: 149, ...settled, economicStructureJson: JSON.stringify({ type: "MANUFACTORY", status: "active" }) },
          { x: 242, y: 149, ...settled, ...extra }
        ]
      };
      return JSON.parse(buildSnapshotTileDetail(snapshot, "player-1", 241, 150)!.townJson as string) as Record<string, unknown>;
    };
    expect(townFor({ economicStructureJson: JSON.stringify({ type: "CLEARING_HOUSE", status: "active" }) }).clearingHouseActive).toBe(true);
    expect(townFor({}).clearingHouseActive).toBeUndefined();
  });
});
