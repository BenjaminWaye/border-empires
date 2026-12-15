// How the storm fog sits on the land beneath it.
//
// Owner, 2026-12-15: on the living map the fog has to make sense as a thing.
// It is the part of the map not yet formed, and it follows the ground: it
// has no shapes of its own, so whatever relief it shows is the land's.

import { DIORAMA_ROCK_PEDESTAL, dioramaSurfaceAt } from "./diorama-height.js";
import { dioramaMassifAt } from "./diorama-massif.js";
import { dioramaRockSculptAt } from "./diorama-rock-sculpt.js";

/** Level of the fog over flat land (the game's own: UNEXPLORED_STORM_Y). */
export const DIORAMA_STORM_LEVEL = 0.27;

/** The highest real surface at a point: the rock where it stands, else the ground. */
export const dioramaTopAt = (x: number, z: number): number => {
  const surface = dioramaSurfaceAt(x, z);
  const massif = dioramaMassifAt(x, z);
  if (massif.rock <= 0.3 || massif.rise <= 0.06) return surface.height;
  return Math.max(surface.height, surface.height - surface.foothill - massif.rise * DIORAMA_ROCK_PEDESTAL + dioramaRockSculptAt(x, z).rise);
};

/** Height of the fog's surface above DIORAMA_STORM_LEVEL at a point: a skin over the land wherever the land stands higher. */
export const dioramaStormSwell = (x: number, z: number): number => {
  // The rock is finer than the fog's mesh, so the fog is laid over the
  // highest point nearby, with room to spare: no crag pokes through it.
  const reach = 0.16;
  const top = Math.max(dioramaTopAt(x, z), dioramaTopAt(x - reach, z), dioramaTopAt(x + reach, z), dioramaTopAt(x, z - reach), dioramaTopAt(x, z + reach));
  const above = top - DIORAMA_STORM_LEVEL;
  return above > 0 ? above * 1.04 + 0.07 : 0;
};
