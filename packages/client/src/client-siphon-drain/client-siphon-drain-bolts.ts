// Shape of the Siphon's electricity (docs/game-mechanics.md "Siphon"), shared
// by the 2D canvas and the true-3D renderer so both crackle the same way.
//   - Ground current: a zigzag from a drained tile's centre to the base of the
//     caster's Aether Tower, with bright packets running towards the tower
//     (the tile's output being pulled in).
//   - Sparks: a few short jags skittering across the drained tile itself.
// Jags come from a small set of fixed patterns flicked between every
// FLICKER_MS: a bolt reshaped at random every frame reads as noise, not
// electricity (see client-map-3d-aether-wall-arc-overlay.ts).

export const FLICKER_MS = 90;
const PATTERNS = 5;
/** Distance between zigzag vertices along a current, in tiles. */
export const CURRENT_STEP_TILES = 0.16;
const CURRENT_JAG_TILES = 0.09;
/** The current stops this far short of the tower's centre, at its base. */
export const CURRENT_TOWER_INSET_TILES = 0.32;
const PACKET_SPACING_TILES = 1.7;
const PACKET_PERIOD_MS = 650;
export const SPARKS_PER_TILE = 3;
export const SPARK_POINTS = 7;
const SPARK_INSET = 0.42;

/** Deterministic hash in [0, 1). */
export const hash01 = (a: number, b: number): number => {
  const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/** Which fixed jag pattern is showing at `nowMs`; `salt` keeps neighbouring bolts out of step. */
export const flickerPattern = (nowMs: number, salt: number): number =>
  Math.floor(hash01(Math.floor(nowMs / FLICKER_MS), salt) * PATTERNS);

/** Sideways offset (tiles) of zigzag vertex `index` of `count`, tapered to zero at both ends. */
export const currentJag = (index: number, count: number, salt: number, pattern: number): number => {
  if (index <= 0 || index >= count - 1) return 0;
  const taper = Math.min(1, index / 2, (count - 1 - index) / 2);
  return (hash01(index + salt * 31, pattern + 1) - 0.5) * 2 * CURRENT_JAG_TILES * taper;
};

/** Brightness 0.4..1 at `alongTiles` from the drained tile: packets travelling towards the tower. */
export const currentPulse = (alongTiles: number, nowMs: number): number => {
  const phase = alongTiles / PACKET_SPACING_TILES - nowMs / PACKET_PERIOD_MS;
  const f = phase - Math.floor(phase);
  const d = Math.min(f, 1 - f);
  return 0.4 + 0.6 * Math.exp(-(d * d) / 0.006);
};

/** Vertex count for a current spanning `lengthTiles` (from tile centre to tower base). */
export const currentPointCount = (lengthTiles: number): number => Math.max(2, Math.ceil(lengthTiles / CURRENT_STEP_TILES) + 1);

/**
 * One spark across a drained tile at `nowMs`: SPARK_POINTS points in tile-local
 * coordinates (-0.5..0.5 on each axis), from one edge towards another. `salt`
 * picks the tile and bolt, so tiles don't spark in unison.
 */
export const sparkPoints = (salt: number, bolt: number, nowMs: number): Array<{ x: number; z: number }> => {
  const pattern = flickerPattern(nowMs, salt * 7 + bolt);
  const r = (n: number): number => hash01(salt * 13 + bolt * 101 + n, pattern + 3);
  const edgePoint = (side: number, along: number): { x: number; z: number } => {
    const u = (along - 0.5) * 2 * SPARK_INSET;
    return side === 0 ? { x: u, z: -SPARK_INSET } : side === 1 ? { x: SPARK_INSET, z: u } : side === 2 ? { x: u, z: SPARK_INSET } : { x: -SPARK_INSET, z: u };
  };
  const fromSide = Math.floor(r(0) * 4);
  const from = edgePoint(fromSide, r(1));
  const to = edgePoint((fromSide + 1 + Math.floor(r(2) * 3)) % 4, r(3));
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dz) || 1;
  const points: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < SPARK_POINTS; i += 1) {
    const t = i / (SPARK_POINTS - 1);
    const jag = i === 0 || i === SPARK_POINTS - 1 ? 0 : (r(10 + i) - 0.5) * 0.16;
    points.push({ x: from.x + dx * t - (dz / length) * jag, z: from.z + dz * t + (dx / length) * jag });
  }
  return points;
};

// Each spark is lit about two flickers in three, so a drained tile crackles
// rather than glows. Shared by 2D and 3D so both flicker in step.
export const sparkLit = (nowMs: number, salt: number, bolt: number): boolean =>
  hash01(Math.floor(nowMs / FLICKER_MS), salt + bolt * 17) >= 0.3;
