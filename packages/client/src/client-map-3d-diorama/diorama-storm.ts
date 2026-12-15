// Unexplored land drawn with the game's own storm fog (owner, 2026-12-15):
// the dark etched storm cloud with its brass survey edge, exactly as the live
// true-3D map draws it (client-map-3d-unexplored-storm), instead of the white
// cloud deck of the first Diorama pass. Nothing here re-implements the look;
// it only tells the shipped layer which of the slice's tiles are unexplored.

import type { Scene } from "three";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { createUnexploredStormLayer } from "../client-map-3d-unexplored-storm/client-map-3d-unexplored-storm.js";
import { dioramaUnexploredDepth } from "./diorama-slice-map.js";

/** Tiles each way from the slice origin that the explored mask covers; past it the layer draws deep storm. */
const MASK_HALF = 62;

export type DioramaStorm = { readonly dispose: () => void };

const unwrap = (value: number, size: number): number => (value > size / 2 ? value - size : value);

/** Whether a slice tile is still unexplored. */
export const dioramaTileIsUnexplored = (tileX: number, tileZ: number): boolean => dioramaUnexploredDepth(tileX + 0.5, tileZ + 0.5) > 0;

export const createDioramaStorm = (scene: Scene): DioramaStorm => {
  const layer = createUnexploredStormLayer(scene);
  // Slice tile (x, z) spans scene [x, x + 1] x [z, z + 1], as a game tile does round a window centred on (0, 0).
  layer.rebuild({ camX: 0, camY: 0, halfW: MASK_HALF, halfH: MASK_HALF }, (wx, wy) =>
    dioramaTileIsUnexplored(unwrap(wx, WORLD_WIDTH), unwrap(wy, WORLD_HEIGHT)) ? "unexplored" : "visible"
  );
  return { dispose: layer.dispose };
};
