// Places the game's existing models on the Diorama ground. Geometry and
// silhouettes are untouched (owner rule): these are the shipped town, AFC and
// dock factories, standing on ground that diorama-height.ts levelled for them.

import type { Scene, Texture } from "three";
import { createDockOverlay } from "../client-map-3d-dock-overlay.js";
import { createFabricationComplexOverlay } from "../client-map-3d-fabrication-complex.js";
import { createTownOverlay } from "../client-map-3d-town-overlay.js";
import { dioramaHeightAt } from "./diorama-height.js";
import { DIORAMA_BUILDINGS } from "./diorama-slice-map.js";

export type DioramaBuildings = { readonly update: (nowMs: number) => void; readonly dispose: () => void };

export const createDioramaBuildings = (scene: Scene, environmentTexture?: Texture): DioramaBuildings => {
  const towns = createTownOverlay(scene, 8, environmentTexture);
  const complexes = createFabricationComplexOverlay(scene, 2, environmentTexture, true);
  const docks = createDockOverlay(scene, 2, environmentTexture);
  for (const building of DIORAMA_BUILDINGS) {
    const cx = building.x + 0.5;
    const cz = building.z + 0.5;
    const y = dioramaHeightAt(cx, cz);
    if (building.kind === "TOWN") towns.addInstance(cx, cz, y, "TOWN", building.x, building.z);
    else if (building.kind === "AFC") complexes.addInstance(cx, cz, y, building.x, building.z);
    // The quay is modelled facing south; the sea is to the east here.
    else docks.addInstance(cx, cz, y, -Math.PI / 2, building.x, building.z);
  }
  towns.commit();
  complexes.commit();
  docks.commit();
  return {
    update: (nowMs) => {
      complexes.update(nowMs);
    },
    dispose: () => {
      towns.dispose();
      complexes.dispose();
      docks.dispose();
    }
  };
};
