import { gzipSync } from "node:zlib";
import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  generateRiverPaths,
  grassShadeAt,
  groundSuits,
  isHillsTileAt,
  regionTypeAt,
  setWorldSeed,
  terrainAt,
  visualLandBiomeAt,
  type LandBiome,
  type RiverPath,
  type WorldStyle
} from "@border-empires/shared";

// The map a native client draws, built from the season's seed with the same
// functions the web client runs in the browser. A native client (Godot) has no
// JavaScript worldgen, so it downloads these layers once per season instead.
// Only seed-derived layers are here: towns, docks, resources and wonders stay
// in the fog-filtered tile stream, so this reveals nothing the web client's own
// local worldgen does not already know.
export type WorldLayersRequest = { seed: number; mapStyle: WorldStyle; worldgenVersion: number };

export type WorldLayersPayload = {
  width: number;
  height: number;
  seed: number;
  mapStyle: WorldStyle;
  worldgenVersion: number;
  // One byte per tile per layer, rows top to bottom, layers back to back,
  // gzipped then base64.
  layers: readonly ["terrain", "biome", "region", "shade", "hills"];
  data: string;
  // One byte per tile, gzipped then base64: which buildings the ground itself suits (building-site.ts), as SITE_BITS.
  // Beside `data`, not in it, so an app that predates it still reads the five layers. Ore deposits are left out:
  // they reach the client tile by tile as they are found.
  siteGround: string;
  rivers: readonly RiverPath[];
};

const TERRAIN_CODES = { SEA: 0, LAND: 1, MOUNTAIN: 2, COASTAL_SEA: 3 } as const;
const BIOME_CODES: Record<LandBiome, number> = {
  GRASS: 0,
  SAND: 1,
  COASTAL_SAND: 2,
  TUNDRA: 3,
  PLAINS: 4,
  JUNGLE: 5,
  MARSH: 6,
  SNOW: 7,
  GRASSLAND: 8
};
// From worldgen v9 PLAINS draws bright green rather than golden tan.
const PLAINS_BRIGHT_CODE = 9;
const REGION_CODES: Record<string, number> = {
  FERTILE_PLAINS: 0,
  DEEP_FOREST: 1,
  BROKEN_HIGHLANDS: 2,
  ANCIENT_HEARTLAND: 3,
  CRYSTAL_WASTES: 4
};
const SITE_BITS = { ore: 1, shore: 2, green: 4 } as const;
const noDeposits = (): undefined => undefined;
const NONE = 255;

export const buildWorldLayers = (request: WorldLayersRequest): WorldLayersPayload => {
  setWorldSeed(request.seed, request.mapStyle, request.worldgenVersion);
  const size = WORLD_WIDTH * WORLD_HEIGHT;
  const raw = new Uint8Array(size * 5);
  const site = new Uint8Array(size);
  const terrain = raw.subarray(0, size);
  const biome = raw.subarray(size, size * 2).fill(NONE);
  const region = raw.subarray(size * 2, size * 3).fill(NONE);
  const shade = raw.subarray(size * 3, size * 4).fill(NONE);
  const hills = raw.subarray(size * 4, size * 5);
  for (let y = 0; y < WORLD_HEIGHT; y += 1) {
    for (let x = 0; x < WORLD_WIDTH; x += 1) {
      const index = y * WORLD_WIDTH + x;
      const kind = terrainAt(x, y);
      terrain[index] = TERRAIN_CODES[kind];
      if (kind !== "LAND") continue;
      const landBiome = visualLandBiomeAt(x, y);
      biome[index] =
        landBiome === undefined ? 0 : landBiome === "PLAINS" && request.worldgenVersion >= 9 ? PLAINS_BRIGHT_CODE : BIOME_CODES[landBiome];
      const regionType = regionTypeAt(x, y);
      if (regionType !== undefined) region[index] = REGION_CODES[regionType] ?? NONE;
      shade[index] = grassShadeAt(x, y) === "LIGHT" ? 1 : 0;
      if (isHillsTileAt(x, y)) hills[index] = 1;
      for (const ground of ["ore", "shore", "green"] as const) if (groundSuits(ground, x, y, noDeposits)) site[index]! |= SITE_BITS[ground];
    }
  }
  return {
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    seed: request.seed,
    mapStyle: request.mapStyle,
    worldgenVersion: request.worldgenVersion,
    layers: ["terrain", "biome", "region", "shade", "hills"],
    data: gzipSync(raw, { level: 9 }).toString("base64"),
    siteGround: gzipSync(site, { level: 9 }).toString("base64"),
    rivers: generateRiverPaths(request.seed)
  };
};
