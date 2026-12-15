// Assembles the Diorama visual slice into a scene. Phase 2 of the visual
// upgrade: a fixed 20x20-tile coastline in the picked Diorama direction.

import type { Scene, Texture } from "three";
import { createDioramaBuildings } from "./diorama-buildings.js";
import { createDioramaCloudUniforms } from "./diorama-clouds.js";
import { createDioramaFogBank } from "./diorama-fog-bank.js";
import { createDioramaOwnershipOverlay } from "./diorama-ownership.js";
import { createDioramaRock } from "./diorama-rock.js";
import { createDioramaScatter } from "./diorama-scatter.js";
import { DIORAMA_SLICE_SIZE } from "./diorama-slice-map.js";
import { createDioramaStorm } from "./diorama-storm.js";
import { createDioramaReach, dioramaHeldOrReachOwnerAt } from "./diorama-reach.js";
import { createDioramaTerritoryWall } from "./diorama-territory-wall.js";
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

/** How far the cloud bank over unexplored land is drawn. */
const SURROUND_BOUNDS_NEAR: DioramaBounds = { minX: -14, minZ: -22, maxX: DIORAMA_SLICE_SIZE + 22, maxZ: DIORAMA_SLICE_SIZE + 14 };

export type DioramaSliceOptions = { readonly townReshade?: boolean; readonly spriteTrees?: boolean; readonly scannedRock?: boolean; readonly whiteClouds?: boolean; readonly flatTerritory?: boolean; readonly hideReach?: boolean; readonly walledTerritory?: boolean };

export type DioramaSlice = { readonly tick: (seconds: number) => void; readonly dispose: () => void };

export const createDioramaSlice = (scene: Scene, environmentTexture?: Texture, options: DioramaSliceOptions = {}): DioramaSlice => {
  const clouds = createDioramaCloudUniforms();
  // Unexplored land: the game's own storm fog, or (comparison only) the white cloud deck.
  const whiteClouds = options.whiteClouds === true;
  if (!whiteClouds) clouds.uCloudBank.value = 0;
  const terrain = createDioramaTerrain(DIORAMA_BOUNDS, clouds, { scannedRock: options.scannedRock === true, sunkUnderStorm: !whiteClouds });
  const surround = createDioramaTerrain(SURROUND_BOUNDS, clouds, { subdivisions: 1, drop: 0.12, hidden: DIORAMA_BOUNDS, scannedRock: options.scannedRock === true, sunkUnderStorm: !whiteClouds });
  const water = createDioramaWater(DIORAMA_BOUNDS, clouds, SURROUND_BOUNDS);
  // Default (owner, 2026-12-15, after the lore): no territory walls, since walls are forts. The reach
  // border is the beacons' signal line, land inside it is clean, and garrisoned land carries the game's
  // settled edge glow. `walledTerritory` and `flatTerritory` keep the two earlier trials for comparison.
  const walled = options.walledTerritory === true;
  const flat = options.flatTerritory === true;
  const ownership = flat ? createDioramaOwnershipOverlay(false) : createDioramaOwnershipOverlay(false, undefined, true);
  ownership.mesh.visible = !walled;
  const wall = walled ? createDioramaTerritoryWall(scene, dioramaHeldOrReachOwnerAt) : undefined;
  const rock = createDioramaRock(clouds, options.scannedRock === true, !whiteClouds);
  const fogBank = createDioramaFogBank(SURROUND_BOUNDS_NEAR);
  fogBank.mesh.visible = whiteClouds;
  const storm = whiteClouds ? undefined : createDioramaStorm(scene, true);
  scene.add(terrain.mesh, surround.mesh, water.mesh, ownership.mesh, rock.mesh, fogBank.mesh);
  const scatter = createDioramaScatter(scene, DIORAMA_BOUNDS, clouds, options.spriteTrees === true);
  const buildings = createDioramaBuildings(scene, environmentTexture, options.townReshade === true ? clouds : undefined);
  const reach = options.hideReach === true || walled ? undefined : createDioramaReach(scene);
  return {
    tick: (seconds) => {
      clouds.uCloudTime.value = seconds;
      water.tick(seconds);
      fogBank.tick(seconds);
      buildings.update(seconds * 1000);
      reach?.update(seconds * 1000);
    },
    dispose: () => {
      scene.remove(terrain.mesh, surround.mesh, water.mesh, ownership.mesh, rock.mesh, fogBank.mesh);
      fogBank.dispose();
      storm?.dispose();
      wall?.dispose();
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
