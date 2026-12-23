import type { DomainTileState } from "@border-empires/game-domain";

// Worldbreaker Shot blast rules for one tile (owner ask 2026-12-17). Pure:
// the command handler (runtime-sovereign-siege-engine-strike-command.ts)
// picks the tiles in the 3x3 crater and decides which are spared; this works
// out what is left of each tile that is hit.
//
// - Every building on the tile is destroyed: its economic structure or
//   monument, fort, Aether Tower and siege engine. AFCs are an empire's landing
//   base and are not touched.
// - A town loses a flat `populationLoss`. If that leaves it with nothing, the
//   town is destroyed: the tile keeps its owner but no longer holds a town.
//   This is the only way a town is destroyed in play.
// - A town that survives never grows again for the rest of the season (owner
//   ask 2026-12-23): the stamp stays with the town through captures, and
//   runtime-population-growth.ts skips it.

type Town = NonNullable<DomainTileState["town"]>;
type PopulationTier = Town["populationTier"];

/** Population an old snapshot's settlement without a count is treated as having (runtime-hydration.ts). */
const SETTLEMENT_FALLBACK_POPULATION = 800;

export type WorldbreakerTownHit = {
  readonly name: string;
  readonly ownerId: string | undefined;
  readonly populationBefore: number;
  readonly populationLost: number;
  readonly populationAfter: number;
  readonly tierBefore: PopulationTier;
  readonly tierAfter: PopulationTier;
  readonly destroyed: boolean;
};

export type WorldbreakerTileOutcome = {
  readonly tile: DomainTileState;
  readonly changed: boolean;
  readonly town: WorldbreakerTownHit | undefined;
  readonly structuresDestroyed: number;
};

/** A surviving town's tier for its new population. A Settlement stays a Settlement. */
export const worldbreakerTierAfter = (tier: PopulationTier, population: number): PopulationTier => {
  if (tier === "SETTLEMENT") return tier;
  if (population >= 5_000_000) return "METROPOLIS";
  if (population >= 1_000_000) return "GREAT_CITY";
  if (population >= 100_000) return "CITY";
  return "TOWN";
};

const blastTown = (town: Town, ownerId: string | undefined, populationLoss: number): WorldbreakerTownHit => {
  const populationBefore = typeof town.population === "number" && Number.isFinite(town.population)
    ? Math.max(0, town.population)
    : town.populationTier === "SETTLEMENT" ? SETTLEMENT_FALLBACK_POPULATION : 0;
  const populationAfter = Math.max(0, populationBefore - populationLoss);
  const destroyed = populationAfter <= 0;
  return {
    name: town.name ?? "",
    ownerId,
    populationBefore,
    populationLost: populationBefore - populationAfter,
    populationAfter,
    tierBefore: town.populationTier,
    tierAfter: destroyed ? town.populationTier : worldbreakerTierAfter(town.populationTier, populationAfter),
    destroyed
  };
};

export const worldbreakerBlastTile = (tile: DomainTileState, populationLoss: number): WorldbreakerTileOutcome => {
  let structuresDestroyed = 0;
  const next: DomainTileState = { ...tile };
  if (next.economicStructure) { next.economicStructure = undefined; structuresDestroyed += 1; }
  if (next.fort) { next.fort = undefined; structuresDestroyed += 1; }
  if (next.observatory) { next.observatory = undefined; structuresDestroyed += 1; }
  if (next.siegeBattery) { next.siegeBattery = undefined; structuresDestroyed += 1; }
  // A sabotage stamp only means something on a standing building.
  if (structuresDestroyed > 0) next.sabotage = undefined;
  let town: WorldbreakerTownHit | undefined;
  if (tile.town) {
    town = blastTown(tile.town, tile.ownerId, populationLoss);
    next.town = town.destroyed ? undefined : {
      ...tile.town, population: town.populationAfter, populationTier: town.tierAfter, populationGrowthPerMinute: 0, growthEndedByWorldbreaker: true
    };
  }
  const changed = structuresDestroyed > 0 || town !== undefined;
  return { tile: changed ? next : tile, changed, town, structuresDestroyed };
};

/** Tiles in the crater: the target and every tile within `radius` (Chebyshev), wrapped onto the map. */
export const worldbreakerCraterTiles = (
  centerX: number,
  centerY: number,
  radius: number,
  world: { readonly width: number; readonly height: number }
): Array<{ x: number; y: number }> => {
  const tiles: Array<{ x: number; y: number }> = [];
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      tiles.push({
        x: (((centerX + dx) % world.width) + world.width) % world.width,
        y: (((centerY + dy) % world.height) + world.height) % world.height
      });
    }
  }
  return tiles;
};
