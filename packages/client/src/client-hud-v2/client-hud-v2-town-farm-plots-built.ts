// The town card's "In this town" rows for Farm Plots and Hydrogarden Plots (playtest Run 7: players couldn't see
// the Farm Plots they had built). The card's other rows come from the server's townModifierTotals, which only
// sums town-wide modifiers; a plot's FOOD is empire slot supply, not a town modifier, so it is counted here from
// the town's own ring for display only and never fed back into any total.
import { FARM_PLOT_FOOD_SLOT_SUPPLY } from "@border-empires/shared";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import type { ClientState } from "../client-state/client-state.js";
import { townRingTiles } from "../client-town-plot-targets/client-town-plot-targets.js";
import type { Tile } from "../client-types.js";

type BuiltGroup = NonNullable<NonNullable<Tile["town"]>["townModifierTotals"]>[number];

const PLOT_TYPES = [
  { type: "FARM_PLOT", singular: "Farm Plot", plural: "Farm Plots" },
  { type: "HYDROGARDEN_PLOT", singular: "Hydrogarden Plot", plural: "Hydrogarden Plots" }
] as const;

/** One row per plot type with an active copy on this town's plots: "2 Farm Plots · FOOD slots +2". */
export const townFarmPlotGroups = (state: Pick<ClientState, "tiles" | "me">, town: Tile): BuiltGroup[] => {
  const counts = new Map<string, number>();
  for (const tile of townRingTiles(state, town)) {
    const structure = tile.economicStructure;
    if (!structure || structure.status !== "active" || tile.ownerId !== state.me) continue;
    if (!PLOT_TYPES.some((plot) => plot.type === structure.type)) continue;
    const assigned = assignedTownForSupportTile(state.tiles, tile, state.me);
    if (assigned?.x !== town.x || assigned.y !== town.y) continue;
    counts.set(structure.type, (counts.get(structure.type) ?? 0) + 1);
  }
  return PLOT_TYPES.flatMap(({ type, singular, plural }) => {
    const count = counts.get(type) ?? 0;
    if (count === 0) return [];
    // Base supply; a Hydrogarden Plot near Hydroworks gives more, shown on the plot itself.
    const food = count * (FARM_PLOT_FOOD_SLOT_SUPPLY[type] ?? 0);
    return [{ heading: `${count} ${count === 1 ? singular : plural}`, modifiers: [{ statLabel: "FOOD slots", valueText: `+${food}`, tone: "positive" as const }] }];
  });
};
