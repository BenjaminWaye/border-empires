// Assembles the Diorama visual slice into a scene. Phase 2 of the visual
// upgrade: a fixed 20x20-tile coastline in the picked Diorama direction.

import type { Scene, Texture } from "three";
import { createDioramaBuildings } from "./diorama-buildings.js";
import { createDioramaCloudUniforms } from "./diorama-clouds.js";
import { createDioramaOwnershipOverlay } from "./diorama-ownership.js";
import { createDioramaRock } from "./diorama-rock.js";
import { createDioramaScatter } from "./diorama-scatter.js";
import { DIORAMA_SLICE_SIZE } from "./diorama-slice-map.js";
import { createDioramaStorm } from "./diorama-storm.js";
import { createDioramaReach, dioramaHeldOrReachOwnerAt } from "./diorama-reach.js";
import { createDioramaTerrain, type DioramaBounds } from "./diorama-terrain.js";
import { createDioramaWater } from "./diorama-water.js";

/** Land drawn past the 20x20 slice so the frame never shows the mesh edge. */
const MARGIN_TILES = 8;
/** Coarse land and sea far past the slice, so no camera sees where the world ends. */
const SURROUND_TILES = 60;

export const DIORAMA_BOUNDS: DioramaBounds = {
  minX: -MARGIN_TILES,
  minZ: -MARGIN_TILES,
  maxX: DIORAMA_SLICE_SIZE + MARGIN_TILES,
  maxZ: DIORAMA_SLICE_SIZE + MARGIN_TILES
};

const SURROUND_BOUNDS: DioramaBounds = {
  minX: -SURROUND_TILES,
  minZ: -SURROUND_TILES,
  maxX: DIORAMA_SLICE_SIZE + SURROUND_TILES,
  maxZ: DIORAMA_SLICE_SIZE + SURROUND_TILES
};

/** `hideReach` leaves out the reach border, to judge the land without it. */
export type DioramaSliceOptions = { readonly hideReach?: boolean };

export type DioramaSlice = { readonly tick: (seconds: number) => void; readonly dispose: () => void };

export const createDioramaSlice = (scene: Scene, environmentTexture?: Texture, options: DioramaSliceOptions = {}): DioramaSlice => {
  const clouds = createDioramaCloudUniforms();
  // Unexplored land is the game's storm fog, so the cloud bank's own shade on the land is off.
  clouds.uCloudBank.value = 0;
  const terrain = createDioramaTerrain(DIORAMA_BOUNDS, clouds, { sunkUnderStorm: true });
  const surround = createDioramaTerrain(SURROUND_BOUNDS, clouds, { subdivisions: 1, drop: 0.12, hidden: DIORAMA_BOUNDS, sunkUnderStorm: true });
  const water = createDioramaWater(DIORAMA_BOUNDS, clouds, SURROUND_BOUNDS);
  // Territory as the live game draws it (owner, 2026-12-15): frontier stripes on all land in reach that
  // is not garrisoned, the settled edge glow on garrisoned land, and the reach signal line round it.
  const ownership = createDioramaOwnershipOverlay(dioramaHeldOrReachOwnerAt);
  const rock = createDioramaRock(clouds, true);
  const storm = createDioramaStorm(scene);
  scene.add(terrain.mesh, surround.mesh, water.mesh, ownership.mesh, rock.mesh);
  const scatter = createDioramaScatter(scene, DIORAMA_BOUNDS, clouds);
  const buildings = createDioramaBuildings(scene, environmentTexture);
  const reach = options.hideReach === true ? undefined : createDioramaReach(scene);
  return {
    tick: (seconds) => {
      clouds.uCloudTime.value = seconds;
      water.tick(seconds);
      buildings.update(seconds * 1000);
      reach?.update(seconds * 1000);
    },
    dispose: () => {
      scene.remove(terrain.mesh, surround.mesh, water.mesh, ownership.mesh, rock.mesh);
      storm.dispose();
      reach?.dispose();
      rock.dispose();
      surround.dispose();
      ownership.dispose();
      scatter.dispose();
      buildings.dispose();
      terrain.dispose();
      water.dispose();
    }
  };
};
