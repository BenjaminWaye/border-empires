// A build greyed with "Need a free FOOD slot" (a Relay Beacon, a refinery, ...) points at the fix: a Farm Plot
// in the town of yours nearest the tile, with a free plot (owner 2026-12-04). The whole row becomes the link,
// "Need a free FOOD slot · Farm Plot ›"; tapping it opens that town's screen with Farm Plot already picked, so
// one more tap (Place) builds it. Same shape as the coin-short Manufactory pointer
// (client-hud-v2-manufactory-pointer.ts). The town is found with the FOOD tracker's own rule
// (nearestFarmPlotTown), and the scan is cached until the tiles or the build queue change.

import type { ClientState } from "../client-state/client-state.js";
import { isFarmPlotTown, nearestFarmPlotTown } from "./client-hud-v2-food-shortage.js";

type Point = { x: number; y: number };
export type FarmPlotPointer = Point & { name?: string };
type PointerState = Pick<ClientState, "tiles" | "me" | "tilesRevision" | "developmentQueue" | "settleProgressByTile" | "autoSettleTargets" | "homeTile"> & {
  tileActionMenu: Pick<ClientState["tileActionMenu"], "currentTileKey">;
};

/** The tile action every pointer preselects in the town screen. */
export const FARM_PLOT_POINTER_ACTION = "build_farm_plot";

const FOOD_SLOT_REASON = /^Need (?:a|\d+) free FOOD slots?\b/;

let source: PointerState | undefined;
let cache: { key: string; pointer: FarmPlotPointer | undefined } | undefined;

/** The HUD's state, set on every render (renderTracker); pointers read it when a row is drawn. */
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
  const towns = [...state.tiles.values()].filter((tile) => !tile.fogged && isFarmPlotTown(tile, state.me));
  const distance = (t: Point): number => (origin ? Math.abs(t.x - origin.x) + Math.abs(t.y - origin.y) : 0);
  const town = nearestFarmPlotTown(state, towns, distance);
  const pointer = town ? { x: town.x, y: town.y, ...(town.name ? { name: town.name } : {}) } : undefined;
  cache = { key, pointer };
  return pointer;
};

/** Where a row greyed with `disabledReason` should point; undefined unless it is short of FOOD slots and a town can take a plot. */
export const farmPlotPointerFor = (disabledReason: string | undefined): FarmPlotPointer | undefined =>
  disabledReason && source && FOOD_SLOT_REASON.test(disabledReason.trim()) ? farmPlotPointerTown(source) : undefined;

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
