import type { Tile } from "../client-types.js";
import type { FortPerimeterCoverage, FortPerimeterWallEdges } from "./client-fort-perimeter.js";

// Fort perimeter wall collapse, shared by both map renderers. When a tile
// stops being covered by its owner's fort perimeter -- the fort's tile was
// Aether Purged, captured, disabled or torn down -- the wall segments it had
// along the old outer edge fall over and sink into the ground instead of
// blinking out. Presentation only: the coverage itself (client-fort-perimeter.ts)
// already drops the walls the moment the fort stops defending.

export const FORT_PERIMETER_COLLAPSE_MS = 1400;
// Hard bound on tracked collapses (a mass purge or a lost block of forts).
// Each entry also expires after FORT_PERIMETER_COLLAPSE_MS.
export const MAX_FORT_PERIMETER_COLLAPSES = 512;

export type FortPerimeterCollapse = {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  /** The sides that were walled before the cover was lost, styled by the tier that covered them. */
  readonly edges: FortPerimeterWallEdges;
  readonly startedAt: number;
};

/**
 * Wall segments that vanished because their tile lost its owner's cover
 * (not because the walled area grew or changed tier). Tiles no longer known
 * or now under fog are skipped: losing sight of a fort is not its walls falling.
 */
export const lostFortPerimeterWalls = (
  previous: FortPerimeterCoverage,
  next: FortPerimeterCoverage,
  tiles: ReadonlyMap<string, Tile>,
  edgesFor: (tile: Pick<Tile, "x" | "y">, coverage: FortPerimeterCoverage) => FortPerimeterWallEdges | undefined
): Array<Omit<FortPerimeterCollapse, "startedAt">> => {
  const lost: Array<Omit<FortPerimeterCollapse, "startedAt">> = [];
  for (const [key, cover] of previous) {
    if (next.get(key)?.ownerId === cover.ownerId) continue;
    const tile = tiles.get(key);
    if (!tile || tile.fogged) continue;
    const edges = edgesFor(tile, previous);
    if (edges) lost.push({ key, x: tile.x, y: tile.y, edges });
  }
  return lost;
};

export type FortPerimeterCollapseTracker = {
  readonly record: (lost: ReadonlyArray<Omit<FortPerimeterCollapse, "startedAt">>, nowMs: number) => void;
  /** Collapses still falling at `nowMs`, by tile key; expired ones are dropped. */
  readonly active: (nowMs: number) => ReadonlyMap<string, FortPerimeterCollapse>;
  readonly clear: () => void;
};

export const createFortPerimeterCollapseTracker = (): FortPerimeterCollapseTracker => {
  const collapses = new Map<string, FortPerimeterCollapse>();
  // The 2D map asks once per drawn tile: prune at most once per timestamp.
  let lastPruneAt = Number.NaN;
  const prune = (nowMs: number): void => {
    if (nowMs === lastPruneAt || collapses.size === 0) return;
    lastPruneAt = nowMs;
    for (const [key, collapse] of collapses) if (nowMs - collapse.startedAt >= FORT_PERIMETER_COLLAPSE_MS) collapses.delete(key);
  };
  return {
    record: (lost, nowMs) => {
      lastPruneAt = Number.NaN;
      prune(nowMs);
      for (const entry of lost) {
        if (collapses.size >= MAX_FORT_PERIMETER_COLLAPSES) break;
        collapses.set(entry.key, { ...entry, startedAt: nowMs });
      }
    },
    active: (nowMs) => {
      prune(nowMs);
      return collapses;
    },
    clear: () => collapses.clear()
  };
};

/** 0 when the wall starts to fall, 1 once it has sunk out of sight. */
export const fortPerimeterCollapseProgress = (collapse: Pick<FortPerimeterCollapse, "startedAt">, nowMs: number): number =>
  Math.min(1, Math.max(0, (nowMs - collapse.startedAt) / FORT_PERIMETER_COLLAPSE_MS));

/** Shared by both renderers: one live set of collapses, fed from the coverage memo. */
export const fortPerimeterCollapses = createFortPerimeterCollapseTracker();
