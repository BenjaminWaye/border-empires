import type { Tile } from "../client-types.js";

export const populationPerMinuteLabel = (deltaPerMinute: number): string => {
  const abs = Math.abs(deltaPerMinute);
  const sign = deltaPerMinute > 0 ? "+" : deltaPerMinute < 0 ? "-" : "";
  if (abs >= 100) return `${sign}${Math.round(abs).toLocaleString()}/m`;
  if (abs >= 10) return `${sign}${abs.toFixed(1)}/m`;
  return `${sign}${abs.toFixed(2)}/m`;
};

export const displayTownPopulationTierLabel = (populationTier: NonNullable<NonNullable<Tile["town"]>["populationTier"]>): string =>
  populationTier === "METROPOLIS" ? "Monumental City" : populationTier === "GREAT_CITY" ? "Great City" : populationTier === "SETTLEMENT" ? "Settlement" : populationTier === "TOWN" ? "Town" : "City";

export const townNextPopulationMilestone = (
  town: NonNullable<Tile["town"]>
): { label: string; targetPopulation: number } | undefined => {
  if (town.populationTier === "SETTLEMENT") return { label: "Town", targetPopulation: 10_000 };
  if (town.populationTier === "TOWN") return { label: "City", targetPopulation: 100_000 };
  if (town.populationTier === "CITY") return { label: "Great City", targetPopulation: 1_000_000 };
  if (town.populationTier === "GREAT_CITY") return { label: "Monumental City", targetPopulation: 5_000_000 };
  return undefined;
};

/**
 * The population a town is growing toward: its next tier, as the town screen's
 * "Growth to City" bar shows. Falls back to the hard cap (POPULATION_MAX) only
 * at the top tier, so lists and cards never show 10,000,000 beside a town
 * whose own screen says 100,000.
 */
export const townPopulationTarget = (
  town: Pick<NonNullable<Tile["town"]>, "populationTier" | "maxPopulation" | "nextPopulationTierUpgrade">
): number =>
  town.nextPopulationTierUpgrade?.requiredPopulation ?? townNextPopulationMilestone(town as NonNullable<Tile["town"]>)?.targetPopulation ?? town.maxPopulation;

export const formatRoughMinutes = (minutes: number): string => {
  if (!Number.isFinite(minutes) || minutes <= 0) return "now";
  if (minutes < 60) return `${Math.ceil(minutes)}m`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.ceil(hours)}h`;
  const days = hours / 24;
  if (days < 14) return `${Math.ceil(days)}d`;
  const weeks = days / 7;
  return `${Math.ceil(weeks)}w`;
};

type TownGrowthOptions = { explainUnfed?: boolean; nowMs?: number };

const activeUntil = (until: number | undefined, nowMs: number): until is number => typeof until === "number" && until > nowMs;

// Which pause is blocking growth. The capture-shock and nearby-war timers ride
// every town payload, while growthModifiers only ride the full town summary —
// so check the timers first, or the reason vanishes after a growth-tick delta.
export const townGrowthBlocker = (
  town: NonNullable<Tile["town"]>,
  nowMs = Date.now()
): "Worldbreaker Shot" | "Recently captured" | "Nearby war" | undefined => {
  // Permanent, so it outranks the timed pauses.
  if (town.growthEndedByWorldbreaker) return "Worldbreaker Shot";
  if (activeUntil(town.captureShockUntil, nowMs)) return "Recently captured";
  if (activeUntil(town.nearbyWarPausedUntil, nowMs)) return "Nearby war";
  const label = town.growthModifiers?.find((modifier) => modifier.deltaPerMinute < 0)?.label;
  return label === "Long time peace" ? undefined : label;
};

const townGrowthPauseReason = (town: NonNullable<Tile["town"]>, options?: TownGrowthOptions): string | undefined => {
  const nowMs = options?.nowMs ?? Date.now();
  const blocker = townGrowthBlocker(town, nowMs);
  if (blocker === "Recently captured") return "recently captured";
  if (blocker === "Nearby war") {
    return activeUntil(town.nearbyWarPausedUntil, nowMs)
      ? `nearby war, resumes in ~${formatRoughMinutes((town.nearbyWarPausedUntil - nowMs) / 60_000)}`
      : "nearby war";
  }
  if (options?.explainUnfed && town.isFed === false) return "town is unfed";
  if (town.population >= town.maxPopulation) return "population cap reached";
  return undefined;
};

export const isTownGrowthPaused = (town: NonNullable<Tile["town"]>, options?: TownGrowthOptions): boolean => {
  if (townGrowthBlocker(town, options?.nowMs)) return true;
  if (options?.explainUnfed && town.isFed === false) return true;
  return (town.populationGrowthPerMinute ?? 0) <= 0;
};

export const shouldShowTownSmoke = (tile: Tile): boolean => {
  const town = tile.town;
  if (!town) return false;
  if (!tile.ownerId) return false;
  if (tile.terrain !== "LAND") return false;
  if (tile.ownershipState !== "SETTLED") return false;
  if (town.isFed === false) return false;
  return !isTownGrowthPaused(town);
};

type TileKeySet = { has(key: string): boolean };
const NO_KEYS: TileKeySet = { has: () => false };

/**
 * Tile keys whose garrison is under way, queued (development queue) or planned by auto-settle: what the tile
 * menu shows as Garrisoning / Garrison queued / Garrison planned. Missing inputs count as empty.
 */
export const garrisonPlannedTileKeys = (state: {
  developmentQueue?: ReadonlyArray<{ kind: string; tileKey: string }> | undefined;
  settleProgressByTile?: TileKeySet | undefined;
  autoSettleTargets?: TileKeySet | undefined;
}): TileKeySet => {
  const queued = new Set((state.developmentQueue ?? []).filter((entry) => entry.kind === "SETTLE").map((entry) => entry.tileKey));
  const progress = state.settleProgressByTile ?? NO_KEYS;
  const planned = state.autoSettleTargets ?? NO_KEYS;
  return { has: (key) => queued.has(key) || progress.has(key) || planned.has(key) };
};

/**
 * Your town whose tile you hold but haven't garrisoned (still FRONTIER): it makes no coin and doesn't grow
 * until it is. Not while a garrison is already on its way (`garrisoning`: garrisonPlannedTileKeys).
 * Neither the unfed warning nor any other status covers this, so a player could sit on a dead town for a day.
 */
export const isOwnTownUngarrisoned = (tile: Tile, localPlayerId: string, garrisoning?: TileKeySet): boolean =>
  Boolean(tile.town) &&
  Boolean(localPlayerId) &&
  tile.ownerId === localPlayerId &&
  tile.terrain === "LAND" &&
  tile.ownershipState === "FRONTIER" &&
  !tile.fogged &&
  tile.optimisticPending !== "settle" &&
  !garrisoning?.has(`${tile.x},${tile.y}`);

// Mirror of the "Town is unfed" line in client-tile-menu-view.ts. The 2D and
// 3D map badges must only paint when the tile-menu would also show the
// unfed warning — otherwise neutral, foreign, or unsettled towns light up
// the map even though clicking them shows no fed/unfed info.
export const shouldShowTownUnfedWarning = (tile: Tile, localPlayerId: string): boolean => {
  const town = tile.town;
  if (!town) return false;
  if (tile.ownerId !== localPlayerId) return false;
  if (tile.terrain !== "LAND") return false;
  if (tile.ownershipState !== "SETTLED") return false;
  if (town.populationTier === "SETTLEMENT") return false;
  if (typeof town.isFed !== "boolean") return false;
  if (town.isFed) return false;
  if ((town.goldPerMinute ?? 0) > 0.001) return false;
  if ((town.populationGrowthPerMinute ?? 0) > 0.001) return false;
  return true;
};

// Mirror of the "Upgrade Town to City"-style action in client-tile-action-logic.ts.
// nextPopulationTierUpgrade is stamped server-side for owned, settled towns
// (live-town-summary.ts) and only reaches the client for non-SETTLEMENT targets
// (CITY/GREAT_CITY/METROPOLIS — client-gateway-sync.ts filters SETTLEMENT's
// always-true Town step), so a badge here means the town has already reached the
// population threshold for its next tier and the tile-menu upgrade action is
// enabled on the population axis. Map badges must only paint when the tile-menu
// would also offer the upgrade — same parity rule as shouldShowTownUnfedWarning.
// The server stamps nextPopulationTierUpgrade for any owner's settled town, not
// just the viewer's, so ownership against the local player must be checked here.
export const shouldShowTownUpgradeReadyBadge = (tile: Tile, localPlayerId: string): boolean => {
  const town = tile.town;
  if (!town) return false;
  if (tile.ownerId !== localPlayerId) return false;
  if (tile.terrain !== "LAND") return false;
  if (tile.ownershipState !== "SETTLED") return false;
  if (town.populationTier === "SETTLEMENT") return false;
  return town.nextPopulationTierUpgrade?.available === true;
};

export const townNextGrowthEtaLabel = (town: NonNullable<Tile["town"]>, options?: TownGrowthOptions): string => {
  const milestone = townNextPopulationMilestone(town);
  if (!milestone) return "Max tier reached";
  const growth = town.populationGrowthPerMinute ?? 0;
  if (town.growthEndedByWorldbreaker && town.population < milestone.targetPopulation) return `${milestone.label} out of reach: growth ended by a Worldbreaker Shot`;
  if (isTownGrowthPaused(town, options)) {
    const pauseReason = townGrowthPauseReason(town, options);
    return pauseReason ? `${milestone.label} growth paused (${pauseReason})` : `${milestone.label} growth paused`;
  }
  const remainingPopulation = Math.max(0, milestone.targetPopulation - town.population);
  if (remainingPopulation <= 0) return `${milestone.label} ready`;
  return `${milestone.label} in ~${formatRoughMinutes(remainingPopulation / growth)}`;
};
