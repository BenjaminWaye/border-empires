import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { buildFedTownKeys } from "../economy-network/economy-network.js";
import type { PlayerRuntimeSummary } from "../player-runtime-summary.js";
import type { SimulationTileWireDelta } from "../runtime-types.js";
import { townWithFreshIsFed } from "./town-fed-heal.js";

// Process counters for the settle-time refresh, appended to /metrics by metrics-prometheus.ts (same pattern as
// muster-march-metrics.ts). Every guard or skip path gets one, so a gate that never (or always) fires shows up without
// a log dive. Monotonic, so a runtime rebuild is harmless.
//   fired              towns whose isFed flipped and were sent (counted per town)
//   skippedUnchanged   settles whose FOOD supply did not move, so no town was re-checked
//   noCacheRechecked   settles with no cached supply to compare; the towns were re-checked anyway (cheap, and safe)
export type TownFedRefreshCounterName = "fired" | "skippedUnchanged" | "noCacheRechecked";

const counters: Record<TownFedRefreshCounterName, number> = { fired: 0, skippedUnchanged: 0, noCacheRechecked: 0 };

export const townFedRefreshCounter = (name: TownFedRefreshCounterName): number => counters[name];

const RESULT_LABELS: Record<TownFedRefreshCounterName, string> = {
  fired: "fired",
  skippedUnchanged: "skipped_unchanged",
  noCacheRechecked: "no_cache_rechecked"
};

export const renderTownFedRefreshPrometheusLines = (): string[] => [
  "# TYPE sim_town_fed_refresh_total counter",
  ...(Object.keys(RESULT_LABELS) as TownFedRefreshCounterName[]).map((name) => `sim_town_fed_refresh_total{result="${RESULT_LABELS[name]}"} ${counters[name]}`)
];

/** Town tile writes plus the fresh fed inputs; shared by the growth tick and the settle-time fed refresh. */
export interface TownFedRefreshDeps {
  tiles: ReadonlyMap<string, DomainTileState>;
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  // Stores a changed town tile in the live map, the snapshot tile cache and the delta stringify cache.
  writeTile: (tileKey: string, tile: DomainTileState) => void;
  emitEvent: (event: SimulationEvent) => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
  invalidateEconomyCachesForPlayer: (playerId: string) => void;
  foodDormantTownKeysForPlayer: (playerId: string) => ReadonlySet<string>;
  /** FOOD supply as currently cached, never rebuilding it; undefined when nothing is cached. */
  cachedFoodSupplyForPlayer: (playerId: string) => number | undefined;
  /** FOOD supply, rebuilt if stale (the PLAYER_UPDATE that follows a settle reads the same cache). */
  foodSupplyForPlayer: (playerId: string) => number;
}

/**
 * Re-checks one player's towns against the fresh fed set and pushes the ones whose isFed flipped, as one
 * TILE_DELTA_BATCH. The delta re-derives the town's coin rate from the same fed set, so a newly fed town shows its
 * coin straight away instead of after the next 60s growth tick. O(player's towns); returns the towns changed.
 */
export const refreshTownFedStateForPlayer = (deps: TownFedRefreshDeps, playerId: string, commandId: string): number => {
  const summary = deps.summaryForPlayer(playerId);
  if (summary.ownedTownTierByTile.size === 0) return 0;
  const fedTownKeys = buildFedTownKeys(playerId, summary, deps.tiles, deps.foodDormantTownKeysForPlayer(playerId));
  const healedTiles: DomainTileState[] = [];
  for (const tileKey of summary.ownedTownTierByTile.keys()) {
    const tile = deps.tiles.get(tileKey);
    const healedTown = tile?.town && tile.ownershipState === "SETTLED" ? townWithFreshIsFed(tile.town, fedTownKeys.has(tileKey)) : undefined;
    if (!tile || !healedTown) continue;
    const healedTile = { ...tile, town: healedTown };
    deps.writeTile(tileKey, healedTile);
    healedTiles.push(healedTile);
  }
  if (healedTiles.length === 0) return 0;
  counters.fired += healedTiles.length;
  // The economy snapshot and tile-yield context read isFed; drop them before building the deltas.
  deps.invalidateEconomyCachesForPlayer(playerId);
  deps.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId, tileDeltas: healedTiles.map((tile) => deps.tileDeltaFromState(tile)) });
  return healedTiles.length;
};

/**
 * Settle-time hook: refreshes the player's town fed state only when this settlement moved their FOOD supply.
 * `foodBefore` is the cached supply read before the tile changed; undefined (nothing cached) counts as changed.
 */
export const refreshTownFedStateIfFoodChanged = (deps: TownFedRefreshDeps, playerId: string, commandId: string, foodBefore: number | undefined): number => {
  if (foodBefore === undefined) {
    counters.noCacheRechecked += 1;
  } else if (deps.foodSupplyForPlayer(playerId) === foodBefore) {
    counters.skippedUnchanged += 1;
    return 0;
  }
  return refreshTownFedStateForPlayer(deps, playerId, commandId);
};
