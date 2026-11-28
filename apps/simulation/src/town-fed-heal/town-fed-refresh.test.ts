import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import type { PlayerRuntimeSummary } from "../player-runtime-summary.js";
import { refreshTownFedStateIfFoodChanged, type TownFedRefreshDeps } from "./town-fed-refresh.js";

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
});
