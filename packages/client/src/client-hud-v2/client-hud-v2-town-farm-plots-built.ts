// The town card's "In this town" rows for Farm Plots and Hydrogarden Plots (playtest Run 7: players couldn't see
// the Farm Plots they had built). The card's other rows come from the server's townModifierTotals, which only
// sums town-wide modifiers; a plot's FOOD is empire slot supply, not a town modifier, so it is counted here from
// the town's own ring for display only and never fed back into any total.
//
// The FOOD figure follows the sim's own count (farmPlotFoodSupply and the Hydroworks bonus in
// apps/simulation/src/resource-slot-view/resource-slot-view.ts): only a working plot supplies FOOD, a Hydrogarden
// Plot still upgrading supplies a Farm Plot's, and a Hydrogarden Plot within HYDROWORKS_RADIUS of your active
// Hydroworks gets HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS more. Plots being built or switched off are counted
// and named, with no FOOD.
import { HYDROWORKS_RADIUS } from "@border-empires/game-domain";
import { FARM_PLOT_FOOD_SLOT_SUPPLY, HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS, WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import { townFarmSiteBonus } from "../client-building-site/client-building-site.js";
import type { ClientState } from "../client-state/client-state.js";
import { plotBelongsToTown, townRingTiles } from "../client-town-plot-targets/client-town-plot-targets.js";
import type { Tile } from "../client-types.js";

type BuiltGroup = NonNullable<NonNullable<Tile["town"]>["townModifierTotals"]>[number];
type PlotType = "FARM_PLOT" | "HYDROGARDEN_PLOT";
type PlotTally = { count: number; food: number; building: number; upgrading: number; off: number };

const LABELS: Record<PlotType, { singular: string; plural: string }> = {
  FARM_PLOT: { singular: "Farm Plot", plural: "Farm Plots" },
  HYDROGARDEN_PLOT: { singular: "Hydrogarden Plot", plural: "Hydrogarden Plots" }
};

const isPlotType = (type: string): type is PlotType => type === "FARM_PLOT" || type === "HYDROGARDEN_PLOT";

/** Whether one of your active Hydroworks is within HYDROWORKS_RADIUS of `tile` (a square of known tiles; no map scan). */
const nearOwnHydroworks = (state: Pick<ClientState, "tiles" | "me">, tile: Tile): boolean => {
  for (let dy = -HYDROWORKS_RADIUS; dy <= HYDROWORKS_RADIUS; dy += 1) {
    for (let dx = -HYDROWORKS_RADIUS; dx <= HYDROWORKS_RADIUS; dx += 1) {
      const other = state.tiles.get(`${wrapX(tile.x + dx, WORLD_WIDTH)},${wrapY(tile.y + dy, WORLD_HEIGHT)}`);
      const structure = other?.economicStructure;
      if (other?.ownerId === state.me && other.ownershipState === "SETTLED" && structure?.type === "HYDROWORKS" && structure.status === "active") return true;
    }
  }
  return false;
};

const tally = (state: Pick<ClientState, "tiles" | "me">, tile: Tile, into: Record<PlotType, PlotTally>): void => {
  const structure = tile.economicStructure;
  if (!structure || !isPlotType(structure.type)) return;
  const row = into[structure.type];
  row.count += 1;
  if (structure.inactiveReason === "manual") {
    row.off += 1;
  } else if (structure.status === "active") {
    // The sim only counts FOOD from the player's settled land.
    if (tile.ownershipState !== "SETTLED") return;
    row.food += FARM_PLOT_FOOD_SLOT_SUPPLY[structure.type] ?? 0;
    if (structure.type === "HYDROGARDEN_PLOT" && nearOwnHydroworks(state, tile)) row.food += HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS;
  } else if (structure.status === "under_construction" && structure.type === "HYDROGARDEN_PLOT") {
    // An upgrade keeps the Farm Plot's FOOD until it completes.
    row.upgrading += 1;
    if (tile.ownershipState === "SETTLED") row.food += FARM_PLOT_FOOD_SLOT_SUPPLY.FARM_PLOT ?? 0;
  } else if (structure.status === "under_construction") {
    row.building += 1;
  } else {
    row.off += 1;
  }
};

/** One row per plot type on this town's plots: "2 Farm Plots · FOOD slots +2 · 1 building". */
export const townFarmPlotGroups = (state: Pick<ClientState, "tiles" | "me">, town: Tile): BuiltGroup[] => {
  const empty = (): PlotTally => ({ count: 0, food: 0, building: 0, upgrading: 0, off: 0 });
  const counts: Record<PlotType, PlotTally> = { FARM_PLOT: empty(), HYDROGARDEN_PLOT: empty() };
  for (const tile of townRingTiles(state, town)) {
    if (tile.economicStructure?.ownerId !== state.me || !plotBelongsToTown(state, town, tile)) continue;
    tally(state, tile, counts);
  }
  // Better ground and neighbours (client-building-site.ts): shown with the plain plots, or with the Hydrogarden Plots when there are none.
  counts[counts.FARM_PLOT.food > 0 ? "FARM_PLOT" : "HYDROGARDEN_PLOT"].food += townFarmSiteBonus(state, town);
  return (Object.keys(LABELS) as PlotType[]).flatMap((type) => {
    const row = counts[type];
    if (row.count === 0) return [];
    const label = LABELS[type];
    const notes = [
      ...(row.building > 0 ? [`${row.building} building`] : []),
      ...(row.upgrading > 0 ? [`${row.upgrading} upgrading`] : []),
      ...(row.off > 0 ? [`${row.off} off`] : [])
    ];
    return [{
      heading: `${row.count} ${row.count === 1 ? label.singular : label.plural}`,
      modifiers: [
        ...(row.food > 0 ? [{ statLabel: "FOOD slots", valueText: `+${Math.round(row.food * 100) / 100}`, tone: "positive" as const }] : []),
        ...notes.map((note) => ({ statLabel: note, valueText: "", tone: "neutral" as const }))
      ]
    }];
  });
};
