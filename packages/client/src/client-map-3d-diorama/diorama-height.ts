// Continuous sculpted height for the Diorama slice. The tile map only decides
// what kind of land is where; this turns it into one smooth surface with no
// tile steps: rolling grass, a beach that slopes into the sea, a rock massif.
// Ground is levelled under every building so models stand on the surface
// (owner rule: no model sunk into the ground).

import { fbm, ridgedFbm, smoothstep } from "./diorama-noise.js";
import { DIORAMA_BUILDINGS, dioramaTileKindAt, type DioramaTileKind } from "./diorama-slice-map.js";

export const DIORAMA_SEA_LEVEL = 0;
export const DIORAMA_GRASS_HEIGHT = 0.16;
const SEA_FLOOR_HEIGHT = -1.5;
const MOUNTAIN_RISE_PER_TILE = 2.0;

type Field = (kind: DioramaTileKind) => number;

const landField: Field = (kind) => (kind === "SEA" ? 0 : 1);
const sandField: Field = (kind) => (kind === "SAND" ? 1 : 0);
const mountainField: Field = (kind) => (kind === "MOUNTAIN" ? 1 : 0);
const forestField: Field = (kind) => (kind === "FOREST" ? 1 : 0);

/** Box-blurred field value at a tile centre. */
const blurredTile = (field: Field, tileX: number, tileZ: number, radius: number): number => {
  let sum = 0;
  let count = 0;
  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const weight = dx === 0 && dz === 0 ? 2 : 1;
      sum += field(dioramaTileKindAt(tileX + dx, tileZ + dz)) * weight;
      count += weight;
    }
  }
  return sum / count;
};

/** Smoothly interpolated blurred field at a world position (tile units). */
const sampleField = (field: Field, x: number, z: number, radius = 1): number => {
  const gx = x - 0.5;
  const gz = z - 0.5;
  const x0 = Math.floor(gx);
  const z0 = Math.floor(gz);
  const fx = smoothstep(0, 1, gx - x0);
  const fz = smoothstep(0, 1, gz - z0);
  const a = blurredTile(field, x0, z0, radius);
  const b = blurredTile(field, x0 + 1, z0, radius);
  const c = blurredTile(field, x0, z0 + 1, radius);
  const d = blurredTile(field, x0 + 1, z0 + 1, radius);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
};

// Distance, in tiles, from a tile centre to the nearest tile that is not
// mountain. Height grows with it, so a massif crests along its own middle line
// instead of being a plateau with a wall round it.
const MASSIF_SEARCH = 4;
const massifDepthCache = new Map<number, number>();
const massifDepthAtTile = (tileX: number, tileZ: number): number => {
  const key = (tileX + 512) * 2048 + (tileZ + 512);
  const cached = massifDepthCache.get(key);
  if (cached !== undefined) return cached;
  let best = dioramaTileKindAt(tileX, tileZ) === "MOUNTAIN" ? MASSIF_SEARCH : 0;
  if (best > 0) {
    for (let dz = -MASSIF_SEARCH; dz <= MASSIF_SEARCH; dz += 1) {
      for (let dx = -MASSIF_SEARCH; dx <= MASSIF_SEARCH; dx += 1) {
        if (dioramaTileKindAt(tileX + dx, tileZ + dz) !== "MOUNTAIN") best = Math.min(best, Math.hypot(dx, dz) - 0.5);
      }
    }
  }
  massifDepthCache.set(key, best);
  return best;
};

const massifDepthAt = (x: number, z: number): number => {
  const gx = x - 0.5;
  const gz = z - 0.5;
  const x0 = Math.floor(gx);
  const z0 = Math.floor(gz);
  const fx = gx - x0;
  const fz = gz - z0;
  const a = massifDepthAtTile(x0, z0);
  const b = massifDepthAtTile(x0 + 1, z0);
  const c = massifDepthAtTile(x0, z0 + 1);
  const d = massifDepthAtTile(x0 + 1, z0 + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
};

export type DioramaSurface = {
  readonly height: number;
  /** 0..1 weights used by the terrain shader. */
  readonly sand: number;
  readonly mountain: number;
  readonly forest: number;
};

const naturalSurfaceAt = (x: number, z: number): DioramaSurface => {
  // Warp the lookup so coast and rock outlines do not follow the tile grid.
  const warpX = (fbm(x * 0.35, z * 0.35, 3, 11) - 0.5) * 1.5;
  const warpZ = (fbm(x * 0.35, z * 0.35, 3, 29) - 0.5) * 1.5;
  const wx = x + warpX;
  const wz = z + warpZ;
  const land = sampleField(landField, wx, wz);
  const landWide = sampleField(landField, wx, wz, 2);
  const sand = sampleField(sandField, wx, wz);
  const forest = sampleField(forestField, wx, wz);

  // A gentle shelf under the shallows that falls away to the open-sea floor,
  // so the water shows a wide turquoise band before it turns deep blue.
  const seabed = -0.04 + SEA_FLOOR_HEIGHT * Math.pow(1 - smoothstep(0, 0.56, landWide), 1.6);
  const shore = smoothstep(0.42, 0.62, land);
  const roll = (fbm(x * 0.22, z * 0.22, 4, 3) - 0.5) * 0.16;
  let height = seabed + (DIORAMA_GRASS_HEIGHT + roll - seabed) * shore;

  // The massif rises from a scree foot to a crest along its middle line, cut
  // by gullies that run down from the crest.
  const depth = massifDepthAt(wx, wz);
  const massif = smoothstep(0.0, 0.75, depth);
  if (depth > 0) {
    // Big ridges set the skyline; spurs run off them; small crags break the
    // faces. Each is a ridged noise, so crests stay sharp, not rounded.
    const crest = ridgedFbm(x * 0.3, z * 0.3, 2, 7);
    const spurs = ridgedFbm(x * 0.9 + crest * 1.3, z * 0.9 - crest * 0.9, 2, 41);
    const crags = ridgedFbm(x * 2.3, z * 2.3, 2, 83);
    const peaks = fbm(x * 0.33, z * 0.33, 2, 61);
    // Faces go up fast from the foot (walls, not ramps); peaks stand well
    // clear of the saddles between them.
    const rise = Math.pow(depth, 0.8) * MOUNTAIN_RISE_PER_TILE;
    const foot = Math.min(1, depth * 1.4);
    height += rise * (0.2 + 0.95 * Math.pow(crest, 1.5) + 0.4 * peaks * peaks)
      + foot * (spurs - 0.3) * 0.5 * (0.35 + crest)
      + foot * (crags - 0.3) * 0.11;
  }
  // A scree apron spreads onto the plain past the foot of the rock.
  const apron = smoothstep(0.08, 0.55, sampleField(mountainField, wx, wz)) * 0.3;
  return { height, sand, mountain: Math.max(massif, apron), forest };
};

/** Height the ground is levelled to under a building. */
const footprintHeight = (kind: string): number => (kind === "DOCK" ? 0.07 : DIORAMA_GRASS_HEIGHT);

export const dioramaSurfaceAt = (x: number, z: number): DioramaSurface => {
  const natural = naturalSurfaceAt(x, z);
  let height = natural.height;
  for (const building of DIORAMA_BUILDINGS) {
    const distance = Math.hypot(x - (building.x + 0.5), z - (building.z + 0.5));
    const level = 1 - smoothstep(building.footprintRadius, building.footprintRadius + 0.9, distance);
    if (level > 0) height += (footprintHeight(building.kind) - height) * level;
    if (building.kind === "DOCK") {
      // A dock has to meet the sea: cut a small bay just east of its quay.
      const east = x - (building.x + 0.5);
      const bay = smoothstep(0.62, 1.15, east) * (1 - smoothstep(0.7, 1.5, Math.abs(z - (building.z + 0.5))));
      height = Math.min(height, height + (-0.3 - height) * bay);
    }
  }
  return { ...natural, height };
};

export const dioramaHeightAt = (x: number, z: number): number => dioramaSurfaceAt(x, z).height;
