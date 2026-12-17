import { createRelicMapOverlay, type RelicMapInstance } from "../client-relic-overlay/relic-map-overlay.js";
import type { Scene } from "three";
import { isRedesignedRelic, WORLD_WIDTH, WORLD_HEIGHT, type NaturalWonderType } from "@border-empires/shared";

/** Samples the terrain height at an integer world corner. */
export type TerrainCornerSampler = (cornerX: number, cornerZ: number) => number;

export type NaturalWonderOverlays = {
  readonly clear: () => void;
  readonly addInstance: (type: NaturalWonderType, centerX: number, centerZ: number, surfaceY: number, wx: number, wy: number, relic?: Pick<RelicMapInstance, "state" | "ownerId" | "ownerColor" | "garrisoned">) => void;
  readonly commit: () => void;
  readonly update: (nowMs: number) => void;
  readonly dispose: () => void;
};

/**
 * Natural-wonder tiles appear on the map only as relic installations
 * (relicVersion 1). The pre-relic animated wonder models are not in the game
 * and were removed; a tile without a relic state draws nothing.
 */
export const createNaturalWonderOverlays = (scene: Scene, cornerYAt: TerrainCornerSampler): NaturalWonderOverlays => {
  const relics = createRelicMapOverlay(scene, 9);

  const addInstance = (_type: NaturalWonderType, centerX: number, centerZ: number, surfaceY: number, wx: number, wy: number, relic?: Pick<RelicMapInstance, "state" | "ownerId" | "ownerColor" | "garrisoned">): void => {
    if (!relic || !isRedesignedRelic(relic.state)) return;
    let foundationY = surfaceY;
    for (let dy = -1; dy <= 2; dy += 1) for (let dx = -1; dx <= 2; dx += 1) {
      foundationY = Math.max(foundationY, cornerYAt((wx + dx + WORLD_WIDTH) % WORLD_WIDTH, (wy + dy + WORLD_HEIGHT) % WORLD_HEIGHT));
    }
    relics.addInstance({ ...relic, x: centerX, z: centerZ, y: foundationY, worldKey: `${wx},${wy}` });
  };

  return {
    clear: () => relics.clear(),
    addInstance,
    commit: () => relics.commit(),
    update: (nowMs) => relics.update(nowMs),
    dispose: () => relics.dispose()
  };
};
