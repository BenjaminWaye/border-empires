import type { DomainTileState } from "@border-empires/game-domain";

import { simulationTileKey } from "../seed-state/seed-state.js";
import type { CoverageTransitionCallback, SecondRefcountWatch, VisibilityCoverageCache } from "../visibility-coverage-raster.js";

/**
 * Landmark peek: a town, dock or AFC tile is visible to a player for as long
 * as at least one of its 8 neighbours is in that player's vision.
 *
 * Implemented as one more refcounted vision source (reason LANDMARK_PEEK_REASON)
 * in the coverage raster, so explored memory, remembered tiles, VISIBLE/FOG
 * deltas and both renderers treat a peeked tile like any other visible tile.
 *
 * Only *base* vision (everything except peeks) triggers a peek: a peeked town
 * must not in turn reveal the dock beside it. A landmark carries at most one
 * peek refcount per viewer, so its base coverage is its count minus that one.
 * Base edges therefore arrive two ways:
 * - the raster's 0↔1 edge (onCoverageEdge) on a tile that is not peeked;
 * - the raster's 1↔2 edge (onSecondRefcountEdge) on a tile that is peeked.
 * The second is only watched on `keys`: landmarks that border another landmark,
 * the only tiles whose base vision can peek something.
 *
 * A peek reports VISIBLE/FOG transitions through the onEnter/onLeave of the
 * coverage call that caused it, so boot seeding (no callbacks) stays silent
 * and live changes reach the fog-delta accumulator like the base edge did.
 *
 * Cost: the common path (an edge on a tile that borders no landmark) is one
 * Map miss. Nothing is persisted; the index is built from tile state on the
 * first edge and the peeks follow from coverage, which is rebuilt at boot.
 * Size is bounded by players × landmarks; see stats().
 */
export const LANDMARK_PEEK_REASON = "landmark-peek";

export type LandmarkTile = Pick<DomainTileState, "x" | "y" | "town" | "dockId" | "afc">;

export const isLandmarkTile = (tile: Partial<LandmarkTile> | undefined): boolean => Boolean(tile && (tile.town || tile.dockId || tile.afc));

type PeekCoverage = Pick<VisibilityCoverageCache, "coverageCount" | "addCells" | "removeCells">;

export type LandmarkPeekDeps = {
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly tiles: () => ReadonlyMap<string, LandmarkTile>;
  /** Player ids that can see: every candidate viewer when a landmark appears. */
  readonly viewerIds: () => Iterable<string>;
  readonly isPeekViewer: (viewerId: string) => boolean;
};

type TransitionCallbacks = { readonly onEnter?: CoverageTransitionCallback; readonly onLeave?: CoverageTransitionCallback };

export type LandmarkPeekStats = { landmarks: number; activePeeks: number; addedTotal: number; removedTotal: number };

// Process-wide monotonic counters, logged at every checkpoint. A process can build several
// runtimes (bootstrap, season rollover), so a live gauge belongs to stats(), not here.
const processTotals = { addedTotal: 0, removedTotal: 0 };
export const landmarkPeekProcessTotals = (): Readonly<typeof processTotals> => ({ ...processTotals });

export class LandmarkPeekTracker implements SecondRefcountWatch {
  /** Landmarks that border another landmark (SecondRefcountWatch). */
  readonly keys = new Set<string>();
  private readonly neighboursByLandmark = new Map<string, string[]>();
  private readonly landmarksByNeighbour = new Map<string, string[]>();
  private readonly peekedByViewer = new Map<string, Set<string>>();
  private coverage: PeekCoverage | undefined;
  private indexed = false;
  private applying = false;
  private activePeeks = 0;
  private addedTotal = 0;
  private removedTotal = 0;

  constructor(private readonly deps: LandmarkPeekDeps) {}

  attach(coverage: PeekCoverage): void {
    this.coverage = coverage;
  }

  /** The raster's 0↔1 edge, for every cell. */
  onCoverageEdge(viewerId: string, tileKey: string, entered: boolean, transition?: CoverageTransitionCallback): void {
    if (this.applying) return;
    if (!this.indexed) this.buildIndex();
    const adjacent = this.landmarksByNeighbour.get(tileKey);
    if (!adjacent || this.isPeeked(viewerId, tileKey)) return;
    this.onBaseEdge(viewerId, adjacent, entered, transition);
  }

  /** The raster's 1↔2 edge, only for `keys`. */
  onSecondRefcountEdge(viewerId: string, tileKey: string, entered: boolean, transition?: CoverageTransitionCallback): void {
    if (this.applying || !this.isPeeked(viewerId, tileKey)) return;
    const adjacent = this.landmarksByNeighbour.get(tileKey);
    if (adjacent) this.onBaseEdge(viewerId, adjacent, entered, transition);
  }

  /** Call on every tile write: a town, dock or AFC appearing or disappearing. */
  landmarkTileChanged(previous: Partial<LandmarkTile> | undefined, next: LandmarkTile, callbacks?: TransitionCallbacks): void {
    if (!this.indexed) return; // the first edge indexes the whole map, this write included
    const was = isLandmarkTile(previous);
    const is = isLandmarkTile(next);
    if (was === is) return;
    const key = simulationTileKey(next.x, next.y);
    if (is) {
      this.indexLandmark(key, next.x, next.y);
      for (const viewerId of this.deps.viewerIds()) {
        if (this.isPeekViewer(viewerId) && this.anyNeighbourBaseVisible(viewerId, key)) this.addPeek(viewerId, key, callbacks?.onEnter);
      }
      return;
    }
    for (const [viewerId, peeked] of this.peekedByViewer) if (peeked.has(key)) this.removePeek(viewerId, key, callbacks?.onLeave);
    this.unindexLandmark(key);
  }

  stats(): LandmarkPeekStats {
    return { landmarks: this.neighboursByLandmark.size, activePeeks: this.activePeeks, addedTotal: this.addedTotal, removedTotal: this.removedTotal };
  }

  private onBaseEdge(viewerId: string, landmarks: readonly string[], entered: boolean, transition: CoverageTransitionCallback | undefined): void {
    if (!this.isPeekViewer(viewerId)) return;
    for (const landmark of landmarks) {
      const peeked = this.isPeeked(viewerId, landmark);
      if (entered && !peeked) this.addPeek(viewerId, landmark, transition);
      else if (!entered && peeked && !this.anyNeighbourBaseVisible(viewerId, landmark)) this.removePeek(viewerId, landmark, transition);
    }
  }

  private isPeekViewer(viewerId: string): boolean {
    return this.deps.isPeekViewer(viewerId);
  }

  private isPeeked(viewerId: string, tileKey: string): boolean {
    return this.peekedByViewer.get(viewerId)?.has(tileKey) ?? false;
  }

  private baseVisible(viewerId: string, tileKey: string): boolean {
    const count = this.coverage?.coverageCount(viewerId, tileKey) ?? 0;
    return count - (this.isPeeked(viewerId, tileKey) ? 1 : 0) > 0;
  }

  private anyNeighbourBaseVisible(viewerId: string, landmark: string): boolean {
    for (const neighbour of this.neighboursByLandmark.get(landmark) ?? []) if (this.baseVisible(viewerId, neighbour)) return true;
    return false;
  }

  private addPeek(viewerId: string, landmark: string, onEnter: CoverageTransitionCallback | undefined): void {
    if (!this.coverage) return;
    let peeked = this.peekedByViewer.get(viewerId);
    if (!peeked) {
      peeked = new Set();
      this.peekedByViewer.set(viewerId, peeked);
    }
    peeked.add(landmark);
    this.activePeeks += 1;
    this.addedTotal += 1;
    processTotals.addedTotal += 1;
    this.applying = true;
    try {
      this.coverage.addCells(viewerId, [landmark], onEnter, LANDMARK_PEEK_REASON);
    } finally {
      this.applying = false;
    }
  }

  private removePeek(viewerId: string, landmark: string, onLeave: CoverageTransitionCallback | undefined): void {
    if (!this.coverage) return;
    this.applying = true;
    try {
      this.coverage.removeCells(viewerId, [landmark], onLeave, LANDMARK_PEEK_REASON);
    } finally {
      this.applying = false;
    }
    const peeked = this.peekedByViewer.get(viewerId);
    peeked?.delete(landmark);
    if (peeked?.size === 0) this.peekedByViewer.delete(viewerId);
    this.activePeeks -= 1;
    this.removedTotal += 1;
    processTotals.removedTotal += 1;
  }

  private buildIndex(): void {
    this.indexed = true;
    for (const [key, tile] of this.deps.tiles()) if (isLandmarkTile(tile)) this.indexLandmark(key, tile.x, tile.y);
  }

  private indexLandmark(key: string, x: number, y: number): void {
    if (this.neighboursByLandmark.has(key)) return;
    const { worldWidth: W, worldHeight: H } = this.deps;
    const neighbours: string[] = [];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const neighbour = simulationTileKey((((x + dx) % W) + W) % W, (((y + dy) % H) + H) % H);
        if (!neighbours.includes(neighbour)) neighbours.push(neighbour);
      }
    }
    this.neighboursByLandmark.set(key, neighbours);
    for (const neighbour of neighbours) {
      const list = this.landmarksByNeighbour.get(neighbour);
      if (list) list.push(key);
      else this.landmarksByNeighbour.set(neighbour, [key]);
      if (this.neighboursByLandmark.has(neighbour)) {
        this.keys.add(neighbour);
        this.keys.add(key);
      }
    }
  }

  private unindexLandmark(key: string): void {
    const neighbours = this.neighboursByLandmark.get(key);
    if (!neighbours) return;
    this.neighboursByLandmark.delete(key);
    this.keys.delete(key);
    for (const neighbour of neighbours) {
      const list = this.landmarksByNeighbour.get(neighbour)?.filter((landmark) => landmark !== key);
      if (list && list.length > 0) this.landmarksByNeighbour.set(neighbour, list);
      else this.landmarksByNeighbour.delete(neighbour);
      if (this.keys.has(neighbour) && !(this.landmarksByNeighbour.get(neighbour)?.length)) this.keys.delete(neighbour);
    }
  }
}
