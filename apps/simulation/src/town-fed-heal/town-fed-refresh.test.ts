import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import type { PlayerRuntimeSummary } from "../player-runtime-summary.js";
import { refreshTownFedStateIfFoodChanged, renderTownFedRefreshPrometheusLines, townFedRefreshCounter, type TownFedRefreshCounterName, type TownFedRefreshDeps } from "./town-fed-refresh.js";

const townTile = (x: number, isFed: boolean): DomainTileState => ({
  x, y: 0, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED",
  town: { type: "MARKET", populationTier: "TOWN", isFed, goldPerMinute: isFed ? 0.01 : 0 }
});

const setup = (foodNow: number, dormantTownKeys: string[]) => {
  const tiles = new Map<string, DomainTileState>([["0,0", townTile(0, false)], ["1,0", townTile(1, true)]]);
  const events: SimulationEvent[] = [];
  let invalidations = 0;
  const deps: TownFedRefreshDeps = {
    tiles,
    summaryForPlayer: () => ({ ownedTownTierByTile: new Map([["0,0", "TOWN"], ["1,0", "TOWN"]]) }) as unknown as PlayerRuntimeSummary,
    writeTile: (key, tile) => { tiles.set(key, tile); },
    emitEvent: (event) => { events.push(event); },
    tileDeltaFromState: (tile) => ({ x: tile.x, y: tile.y }),
    invalidateEconomyCachesForPlayer: () => { invalidations += 1; },
    foodDormantTownKeysForPlayer: () => new Set(dormantTownKeys),
    cachedFoodSupplyForPlayer: () => undefined,
    foodSupplyForPlayer: () => foodNow
  };
  return { deps, tiles, events, invalidations: () => invalidations };
};

describe("refreshTownFedStateIfFoodChanged", () => {
  it("does nothing when FOOD supply did not change", () => {
    const { deps, tiles, events } = setup(4, []);
    expect(refreshTownFedStateIfFoodChanged(deps, "p1", "c1", 4)).toBe(0);
    expect(tiles.get("0,0")?.town?.isFed).toBe(false);
    expect(events).toEqual([]);
  });

  it("flips only the towns whose fed state changed and sends them in one batch", () => {
    const { deps, tiles, events, invalidations } = setup(4, ["1,0"]);
    expect(refreshTownFedStateIfFoodChanged(deps, "p1", "c1", 2)).toBe(2);
    expect(tiles.get("0,0")?.town?.isFed).toBe(true);
    expect(tiles.get("1,0")?.town).toMatchObject({ isFed: false, goldPerMinute: 0 });
    expect(events).toEqual([{ eventType: "TILE_DELTA_BATCH", commandId: "c1", playerId: "p1", tileDeltas: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }]);
    expect(invalidations()).toBe(1);
  });

  it("re-checks when there was no cached supply to compare against, but sends nothing if every town already agrees", () => {
    const { deps, events } = setup(4, ["0,0"]);
    expect(refreshTownFedStateIfFoodChanged(deps, "p1", "c1", undefined)).toBe(0);
    expect(events).toEqual([]);
  });

  describe("counters", () => {
    const snapshot = () => ({
      fired: townFedRefreshCounter("fired"),
      skippedUnchanged: townFedRefreshCounter("skippedUnchanged"),
      noCacheRechecked: townFedRefreshCounter("noCacheRechecked")
    });
    const delta = (before: Record<TownFedRefreshCounterName, number>) => {
      const after = snapshot();
      return { fired: after.fired - before.fired, skippedUnchanged: after.skippedUnchanged - before.skippedUnchanged, noCacheRechecked: after.noCacheRechecked - before.noCacheRechecked };
    };

    it("counts an unchanged-supply skip", () => {
      const before = snapshot();
      refreshTownFedStateIfFoodChanged(setup(4, []).deps, "p1", "c1", 4);
      expect(delta(before)).toEqual({ fired: 0, skippedUnchanged: 1, noCacheRechecked: 0 });
    });

    it("counts each town flipped and sent", () => {
      const before = snapshot();
      refreshTownFedStateIfFoodChanged(setup(4, ["1,0"]).deps, "p1", "c1", 2);
      expect(delta(before)).toEqual({ fired: 2, skippedUnchanged: 0, noCacheRechecked: 0 });
    });

    it("counts a re-check with no cached supply", () => {
      const before = snapshot();
      refreshTownFedStateIfFoodChanged(setup(4, ["0,0"]).deps, "p1", "c1", undefined);
      expect(delta(before)).toEqual({ fired: 0, skippedUnchanged: 0, noCacheRechecked: 1 });
    });

    it("renders one labelled /metrics family", () => {
      const lines = renderTownFedRefreshPrometheusLines();
      expect(lines[0]).toBe("# TYPE sim_town_fed_refresh_total counter");
      expect(lines.slice(1).map((line) => line.split(" ")[0])).toEqual([
        'sim_town_fed_refresh_total{result="fired"}',
        'sim_town_fed_refresh_total{result="skipped_unchanged"}',
        'sim_town_fed_refresh_total{result="no_cache_rechecked"}'
      ]);
    });
  });
});
