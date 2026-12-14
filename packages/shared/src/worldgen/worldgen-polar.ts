// The polar bands: POLAR_BAND rows at the top and bottom of the map, meeting
// across the y wrap. Up to worldgen v13 they are solid MOUNTAIN. From v14
// (owner, 2026-12-14; existing seasons keep the version they were made with)
// they are snow land anyone can claim and cross, broken up by MOUNTAIN that
// both renderers draw entirely white (isWhitePolarPeakAt):
// - a ridge along the seam (the rows where the top and bottom edges meet),
//   unbroken over long stretches so most of the pole can't be crossed, with
//   passes between them;
// - scattered peak clusters on the snow either side.
import { WORLD_WIDTH } from "../config.js";
import { worldgenVersion } from "./worldgen-version.js";
import { valueNoise } from "./worldgen-noise.js";

/** Rows from each edge in the polar bands (the cold latitude bands start here too). */
export const POLAR_BAND = 11;
export const POLAR_SNOWFIELD_MIN_WORLDGEN_VERSION = 14;

// The seam ridge: RIDGE_HALF_ROWS either side of a centre line that wanders up
// to RIDGE_WANDER rows off the seam; present where a slow noise along x is
// above RIDGE_THRESHOLD, which leaves stretches of tens of tiles with passes
// between them.
const RIDGE_HALF_ROWS = 3;
const RIDGE_WANDER = 3;
const RIDGE_CELL = 36;
const RIDGE_THRESHOLD = 0.42;
// Scattered clusters elsewhere in the band, about one tile in eight.
const PEAK_NOISE_CELL = 4;
const PEAK_THRESHOLD = 0.74;

export const isPolarRow = (wy: number, worldHeight: number): boolean => {
  const row = ((wy % worldHeight) + worldHeight) % worldHeight;
  return row < POLAR_BAND || row >= worldHeight - POLAR_BAND;
};

export const polarSnowfieldActive = (): boolean => worldgenVersion() >= POLAR_SNOWFIELD_MIN_WORLDGEN_VERSION;

/** A row of v14+ polar snowfield: its land is snow (TUNDRA, drawn SNOW) and does not spread onto the sea beside it. */
export const isPolarSnowfieldRow = (wy: number, worldHeight: number): boolean => polarSnowfieldActive() && isPolarRow(wy, worldHeight);

// valueNoise does not repeat across the x wrap; blending each sample with the
// one a world-width further on makes x = 0 and x = WORLD_WIDTH agree, so ridges
// and clusters carry on across the seam instead of stopping in a straight cut.
const noiseWrappedX = (wx: number, y: number, cell: number, seed: number): number => {
  const t = (((wx % WORLD_WIDTH) + WORLD_WIDTH) % WORLD_WIDTH) / WORLD_WIDTH;
  return (1 - t) * valueNoise(wx + WORLD_WIDTH, y, cell, seed) + t * valueNoise(wx, y, cell, seed);
};

/** Signed rows from the seam: 0 is the first row, -1 the last (they meet across the wrap). */
const rowsFromSeam = (wy: number, worldHeight: number): number => {
  const row = ((wy % worldHeight) + worldHeight) % worldHeight;
  return row < worldHeight / 2 ? row : row - worldHeight;
};

/** Whether column wx has the seam ridge: false at a pass. */
export const polarRidgeAt = (wx: number, seed: number): boolean => noiseWrappedX(wx, 0, RIDGE_CELL, seed + 2203) > RIDGE_THRESHOLD;

/** Whether a polar-row tile is MOUNTAIN: all of them before v14; the ridge and the scattered clusters from v14. */
export const polarTileIsMountain = (wx: number, wy: number, seed: number, worldHeight: number): boolean => {
  if (!polarSnowfieldActive()) return true;
  const fromSeam = rowsFromSeam(wy, worldHeight);
  if (polarRidgeAt(wx, seed)) {
    const centre = Math.round((noiseWrappedX(wx, 7, 18, seed + 2207) - 0.5) * 2 * RIDGE_WANDER) - 0.5;
    if (Math.abs(fromSeam - centre) <= RIDGE_HALF_ROWS) return true;
  }
  // Rows counted across the seam (offset to stay positive for valueNoise), so
  // clusters carry on across the y wrap too.
  return noiseWrappedX(wx, fromSeam + 4 * POLAR_BAND, PEAK_NOISE_CELL, seed + 1409) > PEAK_THRESHOLD;
};

/** A MOUNTAIN tile both renderers draw entirely white: a peak on a v14+ polar snowfield. */
export const isWhitePolarPeakAt = (wy: number, worldHeight: number): boolean => isPolarSnowfieldRow(wy, worldHeight);
