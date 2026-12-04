// A build greyed with "Need a free FOOD slot" (a Relay Beacon, a refinery, ...) points at the fix: a Farm Plot
// in the town of yours nearest the tile, with a free plot (owner 2026-12-04). The greyed build stays as it was;
// a link beside it, "Farm Plot in Ashford ›", opens that town's screen with Farm Plot already picked, so one
// more tap (Place) builds it. Same shape as the coin-short Manufactory pointer
// (client-hud-v2-manufactory-pointer.ts). The town is found with the FOOD tracker's own rule
// (nearestFarmPlotTown), and the scan is cached until the tiles or the build queue change. No link while the
// player can't pay for a plot (the town screen would only show it greyed) or while Farm Plots already queued
// or building will cover the shortfall (each new tap would queue one more than needed).

import { structureCostDefinition } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { structureManpowerCostForState } from "../client-structure-manpower-cost/client-structure-manpower-cost.js";
import { freeSlotsOf } from "../client-tile-action-logic/client-resource-slot-reason.js";
import { isFarmPlotTown, nearestFarmPlotTown } from "./client-hud-v2-food-shortage.js";

type Point = { x: number; y: number };
export type FarmPlotPointer = Point & { name?: string };
type PointerState = ClientState;

/** The tile action every pointer preselects in the town screen. */
export const FARM_PLOT_POINTER_ACTION = "build_farm_plot";

const FOOD_SLOT_REASON = /^Need (a|\d+) free FOOD slots?\b/;

let source: PointerState | undefined;
let cache: { key: string; pointer: FarmPlotPointer | undefined; building: number } | undefined;

/** The HUD's state, set on every tile-menu render (dockTileActionMenuForHudV2); pointers read it when a row is drawn. */
export const setFarmPlotPointerState = (state: PointerState | undefined): void => {
  source = state;
};

const originOf = (state: PointerState): Point | undefined => {
  const [x, y] = state.tileActionMenu.currentTileKey.split(",").map(Number);
  return Number.isFinite(x) && Number.isFinite(y) && state.tileActionMenu.currentTileKey ? { x: x!, y: y! } : state.homeTile;
};

/** The town nearest the selected tile (else home) that can take a Farm Plot now; cached per tiles/queue revision. */
export const farmPlotPointerTown = (state: PointerState): FarmPlotPointer | undefined => {
  const origin = originOf(state);
  const key = [state.me, state.tilesRevision, state.developmentQueue.length, state.settleProgressByTile.size, state.autoSettleTargets.size, origin?.x, origin?.y].join("|");
  if (cache?.key === key) return cache.pointer;
  const towns: Tile[] = [];
  let building = 0;
  for (const tile of state.tiles.values()) {
    if (!tile.fogged && isFarmPlotTown(tile, state.me)) towns.push(tile);
    const plot = tile.economicStructure;
    if (plot?.type === "FARM_PLOT" && plot.ownerId === state.me && plot.status === "under_construction") building += 1;
  }
  const distance = (t: Point): number => (origin ? Math.abs(t.x - origin.x) + Math.abs(t.y - origin.y) : 0);
  const town = nearestFarmPlotTown(state, towns, distance);
  const pointer = town ? { x: town.x, y: town.y, ...(town.name ? { name: town.name } : {}) } : undefined;
  cache = { key, pointer, building };
  return pointer;
};

/** Farm Plots on their way: queued, or building (a plot supplies its FOOD only once active). */
const pendingFarmPlots = (state: PointerState): number =>
  state.developmentQueue.filter((entry) => entry.kind === "BUILD" && entry.payload.type === "BUILD_STRUCTURE" && entry.payload.structureType === "FARM_PLOT").length +
  (cache?.building ?? 0);

/**
 * Where a row greyed with `disabledReason` should point; undefined unless it is short of FOOD slots, a town can
 * take a plot, a plot is affordable now, and the plots already on their way don't cover the shortfall.
 */
export const farmPlotPointerFor = (disabledReason: string | undefined): FarmPlotPointer | undefined => {
  const need = disabledReason ? FOOD_SLOT_REASON.exec(disabledReason.trim()) : null;
  if (!need || !source) return undefined;
  const state = source;
  const plotCost = Math.ceil(structureManpowerCostForState(state, "FARM_PLOT", structureCostDefinition("FARM_PLOT").manpowerCost ?? 0));
  if (state.manpower < plotCost) return undefined;
  const pointer = farmPlotPointerTown(state);
  const shortfall = (need[1] === "a" ? 1 : Number(need[1])) - freeSlotsOf(state.resourceSlots, "FOOD");
  return pointer && pendingFarmPlots(state) < shortfall ? pointer : undefined;
};

/** The attributes that make a row act on tap (farmPlotPointerClick). */
export const farmPlotPointerAttrs = (at: Point): string => ` data-hud-v2-farm-plot-x="${at.x}" data-hud-v2-farm-plot-y="${at.y}"`;

export const farmPlotPointerTitle = (at: FarmPlotPointer): string => `Build a Farm Plot${at.name ? ` in ${at.name}` : ""}`;

/** A pointer's tap: `go` to its town. True when `target` was one. */
export const farmPlotPointerClick = (target: Element, go: (x: number, y: number) => void): boolean => {
  const el = target.closest<HTMLElement>("[data-hud-v2-farm-plot-x]");
  if (!el) return false;
  const x = Number(el.dataset.hudV2FarmPlotX);
  const y = Number(el.dataset.hudV2FarmPlotY);
  if (Number.isFinite(x) && Number.isFinite(y)) go(x, y);
  return true;
};
