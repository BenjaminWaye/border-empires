// Assembles the Diorama visual slice into a scene. Phase 2 of the visual
// upgrade: a fixed 20x20-tile coastline in the picked Diorama direction.

import type { Scene, Texture } from "three";
import { createDioramaBuildings } from "./diorama-buildings.js";
import { createDioramaCloudUniforms } from "./diorama-clouds.js";
import { createDioramaOwnershipOverlay } from "./diorama-ownership.js";
import { createDioramaScatter } from "./diorama-scatter.js";
import { DIORAMA_SLICE_SIZE } from "./diorama-slice-map.js";
import { createDioramaTerrain, type DioramaBounds } from "./diorama-terrain.js";
import { createDioramaWater } from "./diorama-water.js";

/** Land drawn past the 20x20 slice so the frame never shows the mesh edge. */
const MARGIN_TILES = 14;

export const DIORAMA_BOUNDS: DioramaBounds = {
  minX: -MARGIN_TILES,
  minZ: -MARGIN_TILES,
  maxX: DIORAMA_SLICE_SIZE + MARGIN_TILES,
  maxZ: DIORAMA_SLICE_SIZE + MARGIN_TILES
};

export type DioramaSlice = { readonly tick: (seconds: number) => void; readonly dispose: () => void };

export const createDioramaSlice = (scene: Scene, environmentTexture?: Texture): DioramaSlice => {
  const clouds = createDioramaCloudUniforms();
  const terrain = createDioramaTerrain(DIORAMA_BOUNDS, clouds);
  const water = createDioramaWater(DIORAMA_BOUNDS, clouds);
  const ownership = createDioramaOwnershipOverlay();
  scene.add(terrain.mesh, water.mesh, ownership.mesh);
  const scatter = createDioramaScatter(scene, DIORAMA_BOUNDS, clouds);
  const buildings = createDioramaBuildings(scene, environmentTexture);
  return {
    tick: (seconds) => {
      clouds.uCloudTime.value = seconds;
      water.tick(seconds);
      buildings.update(seconds * 1000);
    },
    dispose: () => {
      scene.remove(terrain.mesh, water.mesh, ownership.mesh);
      ownership.dispose();
      scatter.dispose();
      buildings.dispose();
      terrain.dispose();
      water.dispose();
    }
  };
};
