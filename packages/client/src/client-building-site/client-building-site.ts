// What a plot is worth to a building before it is built there (packages/shared/src/building-site/): the same rule the
// simulation pays by, run on the tiles this player sees. Buildings still going up count as neighbours: the figure is
// for when everything stands.
import { bestSitePlot, farmSiteBonus, siteGroundFor, townArsenalTotals, townSiteTotals, type ArsenalTotals, type BuildableStructureType, type BuildingSite, siteStrength } from "@border-empires/shared";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import type { ClientState } from "../client-state/client-state.js";
import { openTownPlots, plotBelongsToTown, plotRefusalFor, townRingTiles, type TownPlotState } from "../client-town-plot-targets/client-town-plot-targets.js";
import { bestFoodReachPlot, isFoodReachType } from "../client-food-reach/client-food-reach.js";
import type { Tile } from "../client-types.js";

/** `ordered`: plots this kind of building was ordered on in the running pick, neighbours already though no tile shows them yet. */
export type SiteState = Pick<ClientState, "me"> & { tiles: ReadonlyMap<string, Tile>; ordered?: readonly string[] | undefined };
export type SiteGain = { manufactoryStrength: number; tradeNexusCoinPerDay: number; food: number; /** Weapons Factories in plain copies, by kind: one can lift the other. */ arsenal: ArsenalTotals; /** Manufactories still going up, in plain copies: the town's coin does not hold them yet. */ comingStrength: number };

const resourceReader = (state: { tiles: ReadonlyMap<string, Tile> }) => (x: number, y: number): string | undefined => state.tiles.get(`${x},${y}`)?.resource;

const siteOf = (state: SiteState, tile: Tile): BuildingSite | undefined => {
  const structure = tile.economicStructure;
  if (!structure || structure.ownerId !== state.me || tile.ownershipState !== "SETTLED" || !siteGroundFor(structure.type)) return undefined;
  if (structure.status !== "active" && structure.status !== "under_construction") return undefined;
  return structure.inactiveReason === "manual" ? undefined : { x: tile.x, y: tile.y, type: structure.type };
};

/** This town's own buildings whose place matters. */
const townSites = (state: SiteState, town: Tile): BuildingSite[] =>
  [town, ...townRingTiles(state, town).filter((tile) => tile.economicStructure && plotBelongsToTown(state, town, tile))]
    .flatMap((tile) => siteOf(state, tile) ?? []);

const keySite = (key: string, type: string): BuildingSite => {
  const [x, y] = key.split(",").map(Number) as [number, number];
  return { x, y, type };
};

const withOrdered = (sites: BuildingSite[], type: string, ordered: readonly string[] = []): BuildingSite[] =>
  [...sites, ...ordered.filter((key) => !sites.some((site) => `${site.x},${site.y}` === key)).map((key) => keySite(key, type))];

/** What building `type` on `plots` adds to the town, the lift it gives its neighbours included. */
export const siteGain = (state: SiteState, town: Tile, type: BuildableStructureType, plots: readonly string[]): SiteGain => {
  const before = withOrdered(townSites(state, town), type, state.ordered);
  const working = before.filter((site) => state.tiles.get(`${site.x},${site.y}`)?.economicStructure?.status === "active");
  const after = [...before, ...plots.map((key) => keySite(key, type))];
  const resourceAt = resourceReader(state);
  const was = townSiteTotals(before, resourceAt);
  const armsWere = townArsenalTotals(before, resourceAt);
  const armsWill = townArsenalTotals(after, resourceAt);
  const will = townSiteTotals(after, resourceAt);
  return {
    manufactoryStrength: will.manufactoryStrength - was.manufactoryStrength,
    comingStrength: was.manufactoryStrength - townSiteTotals(working, resourceAt).manufactoryStrength,
    tradeNexusCoinPerDay: will.tradeNexusCoinPerDay - was.tradeNexusCoinPerDay,
    food: farmSiteBonus(after, resourceAt) - farmSiteBonus(before, resourceAt),
    arsenal: { titanium: armsWill.titanium - armsWere.titanium, umbrite: armsWill.umbrite - armsWere.umbrite }
  };
};

/**
 * The plot where `type` gives most, the server's own choice for a build on the town itself; the first when all are
 * equal.
 */
export const bestPlotFor = (state: SiteState, town: Tile, type: BuildableStructureType, plots: readonly Tile[]): Tile | undefined => {
  if (isFoodReachType(type)) return bestFoodReachPlot(state, type, plots);
  const sites = siteGroundFor(type) ? withOrdered(townSites(state, town), type, state.ordered) : [];
  return bestSitePlot(type, plots, sites, resourceReader(state));
};

/** The key of the open plot where `type` gives most. */
export const bestOpenPlot = (state: TownPlotState, town: Tile, type: BuildableStructureType): string | undefined => {
  const best = bestPlotFor(state, town, type, openTownPlots(state, town).filter((plot) => plotRefusalFor(plot, type) === undefined));
  return best && `${best.x},${best.y}`;
};

/** Extra FOOD part slots this town's working Farm Plots get from where they stand. */
export const townFarmSiteBonus = (state: SiteState, town: Tile): number =>
  farmSiteBonus(townSites(state, town).filter((site) => state.tiles.get(`${site.x},${site.y}`)?.economicStructure?.status === "active"), resourceReader(state));

/** How many plain copies the Weapons Factory standing on `tile` is worth; 1 outside your towns' plots. */
export const standingFactoryStrength = (state: SiteState, tile: Tile): number => {
  const site = siteOf(state, tile);
  const town = tile.town ? tile : assignedTownForSupportTile(state.tiles, tile, state.me);
  if (!site || !town) return 1;
  const working = townSites(state, town).filter((other) => state.tiles.get(`${other.x},${other.y}`)?.economicStructure?.status === "active");
  return siteStrength(site, working, resourceReader(state));
};
