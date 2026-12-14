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
/**
 * Per-axis wrapped distance bounds from a query point to every point of one
 * cell: no coord in the cell is nearer than `min*` or farther than `max*`.
 * One per query (not per grid), so a callback that queries the grid again
 * cannot overwrite the bounds the outer query is still using.
 */
type CellSpan = { minX: number; maxX: number; minY: number; maxY: number };

export class CoordGrid {
  // One bucket per cell, indexed cy * cellsX + cx (no string keys on the hot path).
  private readonly buckets: (Map<string, GridCoord> | undefined)[];
  private readonly cellIndexByEntryKey = new Map<string, number>();
  private readonly cellsX: number;
  private readonly cellsY: number;
  private readonly offsetsByCellRadius = new Map<number, { x: number[]; y: number[] }>();

  constructor(
    private readonly cellSize: number,
    private readonly width = WORLD_WIDTH,
    private readonly height = WORLD_HEIGHT
  ) {
    this.cellsX = Math.ceil(width / cellSize);
    this.cellsY = Math.ceil(height / cellSize);
    this.buckets = new Array(this.cellsX * this.cellsY);
  }

  private cellIndexX(x: number): number {
    return wrapIndex(Math.floor(wrapIndex(x, this.width) / this.cellSize), this.cellsX);
  }

  private cellIndexY(y: number): number {
    return wrapIndex(Math.floor(wrapIndex(y, this.height) / this.cellSize), this.cellsY);
  }

  set(entryKey: string, coord: GridCoord): void {
    this.delete(entryKey);
    const cellIndex = this.cellIndexY(coord.y) * this.cellsX + this.cellIndexX(coord.x);
    let bucket = this.buckets[cellIndex];
    if (!bucket) {
      bucket = new Map<string, GridCoord>();
      this.buckets[cellIndex] = bucket;
    }
    bucket.set(entryKey, coord);
    this.cellIndexByEntryKey.set(entryKey, cellIndex);
  }

  delete(entryKey: string): void {
    const cellIndex = this.cellIndexByEntryKey.get(entryKey);
    if (cellIndex === undefined) return;
    this.buckets[cellIndex]?.delete(entryKey);
    this.cellIndexByEntryKey.delete(entryKey);
  }

  // Offsets to visit along one axis: a window around the origin cell, or every
  // cell once when the window would wrap onto itself. Cached per radius.
  private static axisOffsets(cellRadius: number, cells: number): number[] {
    if (cellRadius * 2 + 1 >= cells) return Array.from({ length: cells }, (_, index) => index);
    return Array.from({ length: cellRadius * 2 + 1 }, (_, index) => index - cellRadius);
  }

  private offsetsFor(cellRadius: number): { x: number[]; y: number[] } {
    let offsets = this.offsetsByCellRadius.get(cellRadius);
    if (!offsets) {
      offsets = { x: CoordGrid.axisOffsets(cellRadius, this.cellsX), y: CoordGrid.axisOffsets(cellRadius, this.cellsY) };
      this.offsetsByCellRadius.set(cellRadius, offsets);
    }
    return offsets;
  }

  // Wrapped distance bounds along one axis from `p` to cell `cell`'s span.
  // The nearest point of a span is an endpoint (or p itself, inside it); the
  // farthest is at most the span's length beyond the nearest, and never more
  // than half the axis.
  private static axisBounds(p: number, cell: number, cellSize: number, size: number): [number, number] {
    const lo = cell * cellSize;
    const hi = Math.min(lo + cellSize, size) - 1;
    const point = wrapIndex(p, size);
    const min = point >= lo && point <= hi ? 0 : Math.min(wrappedAxisDelta(point, lo, size), wrappedAxisDelta(point, hi, size));
    return [min, Math.min(min + (hi - lo), Math.floor(size / 2))];
  }

  // Visits each non-empty cell that could hold a coord within `radius`, with
  // the distance bounds of that cell, so callers can settle a whole cell
  // without reading its coords.
  private forEachNearbyBucket(
    x: number, y: number, radius: number,
    visit: (bucket: ReadonlyMap<string, GridCoord>, span: Readonly<CellSpan>) => boolean
  ): boolean {
    const offsets = this.offsetsFor(Math.ceil(radius / this.cellSize) + 1);
    const cx = this.cellIndexX(x);
    const cy = this.cellIndexY(y);
    const span: CellSpan = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
    for (const dy of offsets.y) {
      const cellY = wrapIndex(cy + dy, this.cellsY);
      [span.minY, span.maxY] = CoordGrid.axisBounds(y, cellY, this.cellSize, this.height);
      for (const dx of offsets.x) {
        const cellX = wrapIndex(cx + dx, this.cellsX);
        const bucket = this.buckets[cellY * this.cellsX + cellX];
        if (!bucket || bucket.size === 0) continue;
        [span.minX, span.maxX] = CoordGrid.axisBounds(x, cellX, this.cellSize, this.width);
        if (visit(bucket, span)) return true;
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
  // chooseLegacySpawnPlacement's hasNearbySpawn semantics. A cell wholly out
  // of range is skipped and a non-empty cell wholly in range answers at once,
  // so only cells straddling the edge are read coord by coord. Reading every
  // coord of every nearby cell cost the prod sim 3.8s in one landing-site
  // probe on 2026-12-14 (bug report d96e99f7).
  hasWithinChebyshev(x: number, y: number, radius: number): boolean {
    return this.forEachNearbyBucket(x, y, radius, (bucket, span) => {
      if (Math.max(span.minX, span.minY) >= radius) return false;
      if (Math.max(span.maxX, span.maxY) < radius) return true;
      for (const coord of bucket.values()) if (this.chebyshev(x, y, coord.x, coord.y) < radius) return true;
      return false;
    });
  }

  // Manhattan distance less-than-or-equal radius — matches
  // chooseLegacySpawnPlacement's hasNearbyTown/hasNearbyFood semantics.
  hasWithinManhattan(x: number, y: number, radius: number): boolean {
    return this.forEachNearbyBucket(x, y, radius, (bucket, span) => {
      if (span.minX + span.minY > radius) return false;
      if (span.maxX + span.maxY <= radius) return true;
      for (const coord of bucket.values()) if (this.manhattan(x, y, coord.x, coord.y) <= radius) return true;
      return false;
    });
  }

  // Same as hasWithinManhattan, but a candidate coord must also satisfy
  // `matches` (used to require same-land-region membership so a resource
  // across water doesn't count as "nearby").
  hasWithinManhattanMatching(x: number, y: number, radius: number, matches: (coord: GridCoord) => boolean): boolean {
    return this.forEachNearbyBucket(x, y, radius, (bucket, span) => {
      if (span.minX + span.minY > radius) return false;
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
    if (this.cellIndexByEntryKey.size === 0) return undefined;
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
