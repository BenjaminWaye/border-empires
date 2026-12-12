import { Group, Mesh, Scene } from "three";
import { createUmbriteExtractionRigOverlay } from "../client-map-3d-umbrite-extraction-rig.js";
import { projectMeshesToSvg } from "../client-structure-info-catalog/mesh-projection-svg.js";
import { structureReviewSvg } from "../client-structure-info-catalog/structure-review-svg.js";

export const SIEGE_REVIEW_KINDS = ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"] as const;
export const siegeInstallationSvg = structureReviewSvg;

/** Retained art for the rig removed from the gameplay catalogue. */
export const umbriteRigSvg = (): string => {
  const scene = new Scene(), model = createUmbriteExtractionRigOverlay(scene, 1);
  model.addInstance(0, 0, 0, 0, 0); model.commit();
  const root = new Group();
  for (const child of scene.children) if (child instanceof Mesh) root.add(child.clone(false));
  try { return projectMeshesToSvg(root, "Umbrite Rig"); }
  finally { model.dispose(); }
};
