// Where the storm fog lies and how it sits on the land beneath it.
//
// Owner, 2026-12-15: on the game board the fog has to make sense as a thing.
// It is the unformed part of the world: a mass that lies over unexplored land
// and takes its shape only partly, so a mountain under it shows as a swelling
// in the fog, and a mountain at its edge rises out of it.
//
// Two heights make that: the fog's own surface follows what lies beneath at a
// fraction of its height, with soft lumps of its own; and the real ground and
// rock sink under it, so deep in the fog nothing real breaks the surface.

import { DIORAMA_ROCK_PEDESTAL, dioramaSurfaceAt } from "./diorama-height.js";
import { dioramaMassifAt } from "./diorama-massif.js";
import { fbm, smoothstep } from "./diorama-noise.js";
import { dioramaRockSculptAt } from "./diorama-rock-sculpt.js";
import { dioramaUnexploredDepth } from "./diorama-slice-map.js";

/** Level of the fog over flat land (the game's own: UNEXPLORED_STORM_Y). */
export const DIORAMA_STORM_LEVEL = 0.27;
/** Share of a hidden hill's height the fog rises by. */
const FOLLOW = 0.6;
/** Share of its height a hill keeps once it is deep under the fog. */
const SUNK = 0.22;

/** 0 on explored land, rising to 1 about two tiles into the fog. */
export const dioramaBuried = (x: number, z: number): number => smoothstep(0.1, 1.8, dioramaUnexploredDepth(x, z));

/** A ground or rock height as it stands once the fog has partly swallowed it. */
export const dioramaBuriedHeight = (x: number, z: number, height: number): number => {
  const buried = dioramaBuried(x, z);
  if (buried <= 0 || height <= DIORAMA_STORM_LEVEL - 0.07) return height;
  const floor = DIORAMA_STORM_LEVEL - 0.07;
  return height + (floor + (height - floor) * SUNK - height) * buried;
};

/** The highest real surface at a point, before any sinking: the rock where it stands, else the ground. */
export const dioramaTopAt = (x: number, z: number): number => {
  const surface = dioramaSurfaceAt(x, z);
  const massif = dioramaMassifAt(x, z);
  if (massif.rock <= 0.3 || massif.rise <= 0.06) return surface.height;
  return Math.max(surface.height, surface.height - surface.foothill - massif.rise * DIORAMA_ROCK_PEDESTAL + dioramaRockSculptAt(x, z).rise);
};

/** Height of the fog's surface above DIORAMA_STORM_LEVEL at a point. */
export const dioramaStormSwell = (x: number, z: number): number => {
  // At its edge the fog lies right on the slope, so its brass border runs up
  // and over the rock instead of vanishing behind it; further in it sags to
  // a share of the hidden height.
  // The rock is finer than the fog's mesh, so the fog is laid over the
  // highest point nearby, with room to spare: no crag pokes through it.
  const reach = 0.16;
  const top = Math.max(dioramaTopAt(x, z), dioramaTopAt(x - reach, z), dioramaTopAt(x + reach, z), dioramaTopAt(x, z - reach), dioramaTopAt(x, z + reach));
  const above = Math.max(0, top - DIORAMA_STORM_LEVEL);
  const over = above > 0 ? above * (1.05 + (FOLLOW - 1.05) * dioramaBuried(x, z)) + 0.07 : 0;
  // Soft lumps of its own, so even over flat land it is a mass, not a sheet.
  const lumps = (fbm(x * 0.33, z * 0.33, 3, 211) - 0.42) * 0.5 + (fbm(x * 0.9, z * 0.9, 2, 223) - 0.5) * 0.1;
  return over + Math.max(0, lumps) * smoothstep(-0.2, 1.4, dioramaUnexploredDepth(x, z));
};
