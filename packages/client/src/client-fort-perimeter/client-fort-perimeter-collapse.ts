import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import type { FortPerimeterCoverage, FortPerimeterWallEdges } from "./client-fort-perimeter.js";

// Fort perimeter wall collapse, shared by both map renderers. When a fort in
// view stops defending -- its tile was Aether Purged or captured, or it was
// disabled, made dormant or is being torn down -- the wall segments on the
// tiles it covered fall over and sink into the ground instead of blinking out. Presentation only: the coverage itself (client-fort-perimeter.ts)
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

// Widest perimeter reach (Fort and Bastions, FORT_PERIMETER_BY_VARIANT).
const MAX_PERIMETER_RADIUS = 2;

const wrappedDistance = (a: number, b: number, size: number): number => {
  const d = Math.abs(a - b) % size;
  return Math.min(d, size - d);
};

/**
 * Wall segments that vanished because a fort in view was lost: a tile that
 * lost its owner's cover falls only if, within perimeter reach, a fort tile
 * of that owner which was a cover source is still known, not fogged, still
 * carries its fort, and no longer covers. So a fort slipping into fog, a
 * single ring tile changing hands, or the walled area growing just redraw.
 */
export const lostFortPerimeterWalls = (
  previous: FortPerimeterCoverage,
  next: FortPerimeterCoverage,
  tiles: ReadonlyMap<string, Tile>,
  edgesFor: (tile: Pick<Tile, "x" | "y">, coverage: FortPerimeterCoverage) => FortPerimeterWallEdges | undefined
): Array<Omit<FortPerimeterCollapse, "startedAt">> => {
  const lostCover: Array<{ key: string; ownerId: string; tile: Tile }> = [];
  const lostForts: Array<{ x: number; y: number; ownerId: string }> = [];
  for (const [key, cover] of previous) {
    if (next.get(key)?.ownerId === cover.ownerId) continue;
    const tile = tiles.get(key);
    if (!tile || tile.fogged) continue;
    lostCover.push({ key, ownerId: cover.ownerId, tile });
    if (cover.fortHere && tile.fort) lostForts.push({ x: tile.x, y: tile.y, ownerId: cover.ownerId });
  }
  if (lostForts.length === 0) return [];
  const lost: Array<Omit<FortPerimeterCollapse, "startedAt">> = [];
  for (const { key, ownerId, tile } of lostCover) {
    const nearLostFort = lostForts.some(
      (fort) =>
        fort.ownerId === ownerId &&
        wrappedDistance(fort.x, tile.x, WORLD_WIDTH) <= MAX_PERIMETER_RADIUS &&
        wrappedDistance(fort.y, tile.y, WORLD_HEIGHT) <= MAX_PERIMETER_RADIUS
    );
    if (!nearLostFort) continue;
    const edges = edgesFor(tile, previous);
    if (edges) lost.push({ key, x: tile.x, y: tile.y, edges });
  }
  return lost;
};

export type FortPerimeterCollapseTracker = {
  /** `coveredNow` cancels a fall on a tile that is walled again (retaken, re-enabled, an optimistic change reverted). */
  readonly record: (lost: ReadonlyArray<Omit<FortPerimeterCollapse, "startedAt">>, nowMs: number, coveredNow?: (key: string) => boolean) => void;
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
    record: (lost, nowMs, coveredNow) => {
      lastPruneAt = Number.NaN;
      prune(nowMs);
      if (coveredNow) for (const key of collapses.keys()) if (coveredNow(key)) collapses.delete(key);
      for (const entry of lost) {
        if (!collapses.has(entry.key) && collapses.size >= MAX_FORT_PERIMETER_COLLAPSES) continue;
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
