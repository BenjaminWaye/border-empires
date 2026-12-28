// The Farm Plot the build chapter's food-slot step can point at (docs/farm-plot-plan.md): an open plain plot
// in a town the player has garrisoned. It costs manpower, never Coin, and adds a FOOD slot, so it frees the
// slot a Manufactory needs without finding new grain or fish.
//
// First-15 playtest round 2 (2026-11-28): with every food slot in use and no grain or fish in reach, the
// step asked for a scout drone flight toward the nearest unexplored ground. Twice the drone found only sea,
// the step never moved, and the player had 0 Coin and nothing else to do. Grain or fish a drone finds is
// usually outside reach anyway, where Garrison is refused. A Farm Plot in a held town always works.
//
// Only the player's own land is read: town plots are their garrisoned tiles, so nothing in fog is revealed.
//
// First-15 playtest round 4 (pt-optimiser, 2026-11-29): the marked plot was "Beyond your reach" and its menu had
// no Farm Plot. The site is now only a plot that passes farmPlotSiteValid (tutorial-guide-food-marks.ts), the
// shared check every food-step mark goes through: in reach, garrisoned, empty, in a garrisoned town's ring.

import { structureBuildManpowerCost, tileKey } from "@border-empires/shared";
import { structureManpowerCostForState } from "../client-structure-manpower-cost/client-structure-manpower-cost.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townBuildPlots } from "../client-hud-v2/client-hud-v2-town-plots.js";
import { farmPlotSiteValid } from "./tutorial-guide-food-marks.js";

export type GuideFarmPlot = {
  /** An open plain plot in the nearest garrisoned town that has one: tapping it offers Build Farm Plot. */
  site?: { x: number; y: number };
  /** A Farm Plot is queued or under construction: the step waits for it instead of asking for another. */
  underway: boolean;
  /** A Farm Plot (or its Hydrogarden upgrade) stands finished in one of those towns' plots. */
  built?: boolean;
  /** Manpower a Farm Plot costs the player now. */
  cost?: number;
};

/** The step's second line, or the price when the player can't pay it yet: the ask stayed up all session with 126 of 300 manpower (fast playtest run 5, pt-grandparent). */
export const farmPlotWhy = (input: { manpower?: { current: number }; farmPlot?: () => GuideFarmPlot }, affordable: string): string => {
  const plot = input.farmPlot?.();
  if (!plot?.site || plot.cost === undefined || !input.manpower || input.manpower.current >= plot.cost) return affordable;
  return `Needs ${plot.cost} manpower. You have ${Math.floor(input.manpower.current)}.`;
};

export type GuideFarmPlotState = Pick<ClientState, "tiles" | "me" | "developmentQueue">;

const isPlotStructure = (tile: Tile | undefined): boolean =>
  tile?.economicStructure?.type === "FARM_PLOT" || tile?.economicStructure?.type === "HYDROGARDEN_PLOT";

/** A Farm Plot or its Hydrogarden upgrade: a food source, not the building the build chapter teaches. */
export const isFarmPlotTile = (tile: Tile): boolean => isPlotStructure(tile);

const plotBuilding = (tile: Tile | undefined): boolean => {
  // Just tapped: the order is out and the server's structure hasn't arrived yet.
  if (tile?.optimisticPending === "structure_build" && !tile.economicStructure) return true;
  const status = tile?.economicStructure?.status;
  return isPlotStructure(tile) && status !== "active" && status !== "inactive";
};

/** `towns`: the player's garrisoned towns, nearest home first (the guide's build targets). `reach`: the player's reach border (resolveMyReach). */
export const guideFarmPlot = (state: GuideFarmPlotState, towns: ReadonlyArray<{ x: number; y: number }>, reach: ReadonlySet<string>): GuideFarmPlot => {
  const ctx = { tiles: state.tiles, me: state.me, reach, discovered: new Set<string>() };
  let built = false;
  const queuedKeys = new Set(state.developmentQueue.map((entry) => entry.tileKey));
  let underway = state.developmentQueue.some(
    (entry) => entry.kind === "BUILD" && entry.payload.type === "BUILD_STRUCTURE" && entry.payload.structureType === "FARM_PLOT"
  );
  let site: { x: number; y: number } | undefined;
  for (const at of towns) {
    const town = state.tiles.get(tileKey(at.x, at.y));
    if (!town) continue;
    for (const plot of townBuildPlots(state.tiles, town, state.me, queuedKeys) ?? []) {
      const tile = state.tiles.get(plot.key);
      if (plotBuilding(tile)) underway = true;
      else if (isPlotStructure(tile)) built = true;
      // Only where the tile menu offers Build Farm Plot now (a resource tile takes that resource's own building).
      if (!site && plot.state === "open" && farmPlotSiteValid(ctx, tile)) site = { x: tile.x, y: tile.y };
    }
  }
  return { ...(site ? { site } : {}), underway, built };
};

export const farmPlotManpowerCost = (state: Parameters<typeof structureManpowerCostForState>[0]): number =>
  structureManpowerCostForState(state, "FARM_PLOT", structureBuildManpowerCost("FARM_PLOT"));
