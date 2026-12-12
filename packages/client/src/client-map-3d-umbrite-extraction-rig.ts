import type { Scene, Texture } from "three";
import { createDistrictOverlay } from "./client-town-district/district-overlay.js";

export type UmbriteExtractionRigOverlay = {
  readonly clear: () => void;
  readonly addInstance: (sceneX: number, sceneZ: number, surfaceY: number, worldTileX: number, worldTileY: number) => void;
  readonly commit: () => void;
  readonly dispose: () => void;
};

// Live refined-Umbrite-field artwork, also used in the catalogue. It shares
// refinery architecture and marble materials; the rig is not built separately.
export const createUmbriteExtractionRigOverlay = (scene: Scene, maxTiles: number, buildingEnvironmentTexture?: Texture): UmbriteExtractionRigOverlay => {
  const model = createDistrictOverlay(scene, maxTiles, buildingEnvironmentTexture);
  return {
    clear: model.clear,
    addInstance: (x, z, y) => model.add({ kind: "UMBRITE_RIG_HOUSING", x, y, z, foundation: false, operational: true }),
    commit: model.commit,
    dispose: model.dispose
  };
};
