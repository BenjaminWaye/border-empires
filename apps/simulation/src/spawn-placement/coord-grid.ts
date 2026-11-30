import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";

export type GridCoord = { x: number; y: number };

// The world is a torus: it wraps on both axes (see wrapX/wrapY and
// wrappedChebyshevDistance in @border-empires/shared). Every spawn-placement
// distance must use the shorter way round, or a site beside the x=0 / x=639
// seam looks far from land that is really next door.
const wrappedAxisDelta = (a: number, b: number, size: number): number => {
  const delta = (((a - b) % size) + size) % size;
  return Math.min(delta, size - delta);
};

export const toroidalChebyshevDistance = (ax: number, ay: number, bx: number, by: number, width = WORLD_WIDTH, height = WORLD_HEIGHT): number =>
  Math.max(wrappedAxisDelta(ax, bx, width), wrappedAxisDelta(ay, by, height));

export const toroidalManhattanDistance = (ax: number, ay: number, bx: number, by: number, width = WORLD_WIDTH, height = WORLD_HEIGHT): number =>
  wrappedAxisDelta(ax, bx, width) + wrappedAxisDelta(ay, by, height);

const wrapIndex = (value: number, size: number): number => ((value % size) + size) % size;

/**
 * Uniform-grid spatial index answering "is there a coordinate within radius
 * of (x,y)" in O(cells covering the radius) instead of O(all coordinates).
 *
 * chooseLegacySpawnPlacement's random-placement search calls this kind of
 * check up to ~24,000 times per spawn attempt (once per candidate tried
 * across its search passes). settledCoords in particular tracks every owned
 * tile across every player — not one point per player — so on a mature world
 * that's thousands of coordinates; a linear .some() scan against it, times
 * ~24,000 attempts, was found under load testing to cost ~230-250ms per new
 * player connecting (confirmed via direct instrumentation: settled=4888,
 * attempts=23000+ before the search's minSpawnDistance requirement finally
 * relaxed enough to succeed). Bucketing by a fixed cell size turns each
 * "nearby" check into a handful of small bucket scans instead.
 *
 * Cells and distances wrap on both axes, matching the toroidal world.
 */
export class CoordGrid {
  private readonly buckets = new Map<string, Map<string, GridCoord>>();
  private readonly cellKeyByEntryKey = new Map<string, string>();
  private readonly cellsX: number;
  private readonly cellsY: number;

  constructor(
    private readonly cellSize: number,
    private readonly width = WORLD_WIDTH,
    private readonly height = WORLD_HEIGHT
  ) {
    this.cellsX = Math.ceil(width / cellSize);
    this.cellsY = Math.ceil(height / cellSize);
  }

  private cellIndexX(x: number): number {
    return wrapIndex(Math.floor(wrapIndex(x, this.width) / this.cellSize), this.cellsX);
  }

  private cellIndexY(y: number): number {
    return wrapIndex(Math.floor(wrapIndex(y, this.height) / this.cellSize), this.cellsY);
  }

  set(entryKey: string, coord: GridCoord): void {
    this.delete(entryKey);
    const cellKey = `${this.cellIndexX(coord.x)}:${this.cellIndexY(coord.y)}`;
    let bucket = this.buckets.get(cellKey);
    if (!bucket) {
      bucket = new Map<string, GridCoord>();
      this.buckets.set(cellKey, bucket);
    }
    bucket.set(entryKey, coord);
    this.cellKeyByEntryKey.set(entryKey, cellKey);
  }

  delete(entryKey: string): void {
    const cellKey = this.cellKeyByEntryKey.get(entryKey);
    if (cellKey === undefined) return;
    this.buckets.get(cellKey)?.delete(entryKey);
    this.cellKeyByEntryKey.delete(entryKey);
  }

  // Offsets to visit along one axis: a window around the origin cell, or every
  // cell once when the window would wrap onto itself.
  private static axisOffsets(cellRadius: number, cells: number): number[] {
    if (cellRadius * 2 + 1 >= cells) return Array.from({ length: cells }, (_, index) => index);
    return Array.from({ length: cellRadius * 2 + 1 }, (_, index) => index - cellRadius);
  }

  private forEachNearbyBucket(x: number, y: number, radius: number, visit: (bucket: ReadonlyMap<string, GridCoord>) => boolean): boolean {
    const cellRadius = Math.ceil(radius / this.cellSize) + 1;
    const cx = this.cellIndexX(x);
    const cy = this.cellIndexY(y);
    const offsetsX = CoordGrid.axisOffsets(cellRadius, this.cellsX);
    const offsetsY = CoordGrid.axisOffsets(cellRadius, this.cellsY);
    for (const dy of offsetsY) {
      for (const dx of offsetsX) {
        const bucket = this.buckets.get(`${wrapIndex(cx + dx, this.cellsX)}:${wrapIndex(cy + dy, this.cellsY)}`);
        if (bucket && visit(bucket)) return true;
      }
    }
    return false;
  }

  private chebyshev(ax: number, ay: number, bx: number, by: number): number {
    return toroidalChebyshevDistance(ax, ay, bx, by, this.width, this.height);
  }

  private manhattan(ax: number, ay: number, bx: number, by: number): number {
    return toroidalManhattanDistance(ax, ay, bx, by, this.width, this.height);
  }

  // Chebyshev distance strictly less than radius — matches
  // chooseLegacySpawnPlacement's hasNearbySpawn semantics.
  hasWithinChebyshev(x: number, y: number, radius: number): boolean {
    return this.forEachNearbyBucket(x, y, radius, (bucket) => {
      for (const coord of bucket.values()) if (this.chebyshev(x, y, coord.x, coord.y) < radius) return true;
      return false;
    });
  }

  // Manhattan distance less-than-or-equal radius — matches
  // chooseLegacySpawnPlacement's hasNearbyTown/hasNearbyFood semantics.
  hasWithinManhattan(x: number, y: number, radius: number): boolean {
    return this.hasWithinManhattanMatching(x, y, radius, () => true);
  }

  // Same as hasWithinManhattan, but a candidate coord must also satisfy
  // `matches` (used to require same-land-region membership so a resource
  // across water doesn't count as "nearby").
  hasWithinManhattanMatching(x: number, y: number, radius: number, matches: (coord: GridCoord) => boolean): boolean {
    return this.forEachNearbyBucket(x, y, radius, (bucket) => {
      for (const coord of bucket.values()) if (this.manhattan(x, y, coord.x, coord.y) <= radius && matches(coord)) return true;
      return false;
    });
  }

  // Chebyshev distance to the single nearest tracked coord, for callers that
  // need to rank candidates by actual distance rather than just a
  // within-radius check (e.g. picking the spawn site farthest from every
  // settled player). Uses the same bucket structure as the within-radius
  // queries above via expanding-radius search, instead of a linear scan over
  // every tracked coord — settledGrid in particular can hold thousands of
  // entries, and this can be called once per still-open fair-spawn-site
  // candidate, so a linear scan here would reintroduce the
  // O(candidates * coords) cost this grid was built to avoid.
  nearestDistance(x: number, y: number): number | undefined {
    if (this.cellKeyByEntryKey.size === 0) return undefined;
    let best: number | undefined;
    let radius = this.cellSize;
    while (true) {
      this.forEachNearbyBucket(x, y, radius, (bucket) => {
        for (const coord of bucket.values()) {
          const distance = this.chebyshev(x, y, coord.x, coord.y);
          if (best === undefined || distance < best) best = distance;
        }
        return false;
      });
      // forEachNearbyBucket scans every cell that could contain a coord
      // within `radius`, so once the best distance found so far is itself
      // <= radius, nothing outside the scanned area could possibly be
      // closer -- it's the true global nearest. A wrapped distance never
      // exceeds half the world, so the loop ends once the scan covers it all.
      if (best !== undefined && best <= radius) return best;
      radius *= 2;
    }
  }
}
