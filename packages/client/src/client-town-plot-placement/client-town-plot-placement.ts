// Picking a town's build plot on the map (phones): the town screen hides, the
// town's open plots glow, and a tap on the map moves the chosen plot instead
// of selecting a tile. One pick runs at a time, so this is a single slot read
// by the map input (handleTownPlotPlacementTap) and drawn by both renderers
// through the shared picker highlight (refinery-picker-highlight.ts: 2D
// district-canvas.ts, true-3D client-map-3d-placement-overlay.ts). The HUD
// side (client-hud-v2-town-plot-pick.ts) owns starting, confirming and the bar.
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { buildRefineryHighlight, setRefineryPickerHighlight } from "../client-refineries/refinery-picker-highlight.js";

export type TownPlotPlacement = {
  readonly townKey: string;
  readonly actionId: string;
  /** Open plots that can take the building, in support-ring order; never empty while a pick runs. */
  readonly candidates: readonly string[];
  readonly chosenKey: string;
  /** Set by a tap off the glowing plots until the next tap, so the bar can say where to tap. */
  readonly missed?: boolean;
  /** How many this pick has built so far: after Build here the pick stays open on the next plot. */
  readonly placed?: number;
  /** The plots it built on so far, counted as neighbours before the server shows the buildings. */
  readonly ordered?: readonly string[];
  /** How many to build at once (the bar's slider); the chosen plot and its nearest open neighbours are framed. */
  readonly count?: number;
  /** For a building that works at a distance (Hydroworks, Ministry Hall): the tiles it would reach from each plot, lit up with it. */
  readonly reaches?: ReadonlyMap<string, readonly string[]>;
};

const parseKey = (key: string): [number, number] => {
  const [x, y] = key.split(",").map(Number);
  return [x ?? 0, y ?? 0];
};

/**
 * The plots the pick will build on, in order: the chosen one, then the other candidates nearest it first
 * (ties in ring order), `count` of them -- so pulling the slider further frames more plots, spreading out
 * from the one the player chose.
 */
export const townPlotPickSelection = (pick: TownPlotPlacement): string[] => {
  const [cx, cy] = parseKey(pick.chosenKey);
  // The world wraps: a plot across the seam from the chosen one is its neighbour, not the far side of the map.
  const wrapped = (delta: number, size: number): number => Math.min(Math.abs(delta) % size, size - (Math.abs(delta) % size));
  const distance = (key: string): number => {
    const [x, y] = parseKey(key);
    return Math.max(wrapped(x - cx, WORLD_WIDTH), wrapped(y - cy, WORLD_HEIGHT));
  };
  const rest = pick.candidates.filter((key) => key !== pick.chosenKey)
    .map((key, index) => ({ key, index, d: distance(key) }))
    .sort((a, b) => a.d - b.d || a.index - b.index)
    .map(({ key }) => key);
  return [pick.chosenKey, ...rest].slice(0, Math.max(1, pick.count ?? 1));
};

/** Body class while a pick runs: the town screen's panels hide and the pick bar shows. */
export const TOWN_PLOT_PICK_BODY_CLASS = "hud-v2-town-plot-picking";

let active: TownPlotPlacement | undefined;
/** Returns false when the pick no longer applies (it then clears itself) and the tap should select as usual. */
type PlotTapHandler = (x: number, y: number) => boolean;
let onTap: PlotTapHandler | undefined;

export const townPlotPlacement = (): TownPlotPlacement | undefined => active;

const syncView = (): void => {
  setRefineryPickerHighlight(active
    ? buildRefineryHighlight([
      { keys: active.candidates, tone: "eligible" },
      { keys: active.reaches?.get(active.chosenKey) ?? [], tone: "focus" },
      { keys: townPlotPickSelection(active), tone: "site" }
    ])
    : undefined);
  if (typeof document !== "undefined") document.body?.classList.toggle(TOWN_PLOT_PICK_BODY_CLASS, Boolean(active));
};

/** Starts or updates the pick. Without a `tap` handler the pick lets map taps through, so it can never trap them. */
export const setTownPlotPlacement = (next: TownPlotPlacement, tap?: PlotTapHandler): void => {
  active = next;
  if (tap) onTap = tap;
  syncView();
};

/** Ends the pick (confirm, cancel, or the town screen closing); a no-op when none runs. */
export const clearTownPlotPlacement = (): void => {
  if (!active) return;
  active = undefined;
  onTap = undefined;
  syncView();
};

/** Map input: true when a pick took this tap, so it must not select the tile. */
export const handleTownPlotPlacementTap = (x: number, y: number): boolean => {
  if (!active) return false;
  if (onTap?.(x, y)) return true;
  clearTownPlotPlacement();
  return false;
};

/** The server refused these builds: the bar stops counting them. It still said "✓ 1 queued" for a depot that never came (six-player playtest 2027-01-03, pt-grandparent). */
export const forgetPlotOrders = (tileKeys: ReadonlySet<string>): void => {
  const refused = active?.ordered?.filter((key) => tileKeys.has(key)).length ?? 0;
  if (!active || refused === 0) return;
  active = { ...active, placed: Math.max(0, (active.placed ?? 0) - refused), ordered: (active.ordered ?? []).filter((key) => !tileKeys.has(key)) };
};
