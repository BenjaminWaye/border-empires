// The galaxy's stars for the Sector Map (docs/sector-map-plan.md §8, owner
// direction 2026-12-04): every Sector world sits on a star, and every star no
// sector holds yet is an unclaimed frontier world a House can pay to open.
// A star is just its index: its place is derived from the index alone, so the
// server stores one integer per sector and every client draws the same galaxy.
// Placing never depends on how many stars there are, so when the galaxy grows
// (new stars added as the unclaimed ones run low) no star ever moves.

/** Stars in the galaxy before any are held. */
export const GALAXY_BASE_STAR_COUNT = 1_200;
/** The galaxy grows by this many stars at a time. */
export const GALAXY_STAR_GROWTH_STEP = 400;
/** The galaxy grows whenever fewer than this many stars are left unclaimed. */
export const GALAXY_MIN_FREE_STARS = 300;
/** An upper bound on any star index, so a request can never name an absurd one. */
export const GALAXY_MAX_STAR_INDEX = 1_000_000;
/** The empty heart of the disc, where the Core is drawn (a share of the disc's radius). */
export const GALAXY_CORE_RADIUS = 0.14;

export const isGalaxyStarIndex = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value < GALAXY_MAX_STAR_INDEX;

/**
 * How many stars the galaxy has, given the stars sectors hold: at least the base count, past the highest
 * held star, and with at least GALAXY_MIN_FREE_STARS unclaimed.
 */
export const galaxyStarCount = (held: Iterable<number>): number => {
  const taken = new Set(held);
  let highest = -1;
  for (const star of taken) highest = Math.max(highest, star);
  let count = GALAXY_BASE_STAR_COUNT;
  const heldBelow = (limit: number): number => {
    let n = 0;
    for (const star of taken) if (star < limit) n += 1;
    return n;
  };
  while (count <= highest || count - heldBelow(count) < GALAXY_MIN_FREE_STARS) count += GALAXY_STAR_GROWTH_STEP;
  return count;
};

/** A well-mixed 32-bit hash of an integer (lowbias32), so neighbouring indexes land far apart. */
const mix = (value: number): number => {
  let x = value >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
};

/** The n-th pseudo-random number in [0, 1) for a star. */
const unit = (index: number, n: number): number => mix(mix(index + 0x9e3779b9) ^ Math.imul(n + 1, 0x85ebca6b)) / 4294967296;

const ARMS = 4;
/** How far each arm winds (radians) from the Core to the rim. */
const ARM_WINDING = 4.2;

/**
 * Where a star is, in disc units: x and y within the unit disc (the Core at 0,0), z the disc's thin
 * thickness, thicker near the Core. A four-armed spiral with wide scatter, so it reads as a galaxy
 * rather than as four lines.
 */
export const galaxyStarPoint = (index: number): { x: number; y: number; z: number } => {
  // Uniform by area between the Core and the rim.
  const r = Math.sqrt(GALAXY_CORE_RADIUS ** 2 + unit(index, 0) * (1 - GALAXY_CORE_RADIUS ** 2));
  const arm = Math.floor(unit(index, 1) * ARMS);
  // Scatter around the arm: most stars near it, some between arms.
  const spread = (unit(index, 2) - 0.5) * (unit(index, 3) < 0.7 ? 0.9 : 2.4);
  const theta = (arm / ARMS) * Math.PI * 2 + r * ARM_WINDING + spread;
  const thickness = 0.02 + 0.06 * (1 - r);
  return { x: r * Math.cos(theta), y: r * Math.sin(theta), z: (unit(index, 4) + unit(index, 5) - 1) * thickness };
};

/**
 * An unclaimed star for a sector ordered without choosing one (and for sectors from before stars):
 * a deterministic start from the seed, then the next star no sector holds.
 */
export const pickFreeGalaxyStar = (held: Iterable<number>, seed: string): number => {
  const taken = new Set(held);
  const count = galaxyStarCount(taken);
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) hash = Math.imul(hash ^ seed.charCodeAt(i), 0x01000193);
  const start = mix(hash) % count;
  for (let step = 0; step < count; step += 1) {
    const star = (start + step) % count;
    if (!taken.has(star)) return star;
  }
  // Unreachable: galaxyStarCount always leaves free stars.
  return count;
};
