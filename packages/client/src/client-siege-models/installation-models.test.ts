import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Box3, InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import { createDistrictGeometry } from "../client-town-district/district-geometry.js";
import { createStructureReviewModel } from "../client-structure-info-catalog/structure-review-model.js";
import { fortificationOverlayKindForTile } from "../client-fortification-overlays/client-fortification-overlays.js";
import { createUmbriteExtractionRigOverlay } from "../client-map-3d-umbrite-extraction-rig.js";
import { createSiegeTowerOverlay } from "../client-map-3d-siege-tower-overlay.js";
import { BUILD_MENU_ART_CROP } from "../client-build-menu-icons/client-build-menu-art-crop.js";
import { buildMenuArtUrl } from "../client-structure-art/client-structure-art.js";
import { SIEGE_REVIEW_KINDS, siegeInstallationSvg, umbriteRigSvg } from "./installation-art.js";

// Readability at map scale and bounded geometry are design contracts, not
// snapshots of individual decorative parts.
describe("rig and siege installation family", () => {
  it.each(["UMBRITE_RIG_HOUSING", "BATTERY_HOUSING", "SIEGE_HOUSING", "DREAD_HOUSING"] as const)("keeps %s on one shared-scale foundation with bounded merged detail", kind => {
    const model = createDistrictGeometry(kind, false);
    const bounds = new Box3();
    let triangles = 0;
    for (const geometry of Object.values(model.layers)) {
      geometry.computeBoundingBox(); bounds.union(geometry.boundingBox!);
      triangles += (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;
      expect(geometry.getAttribute("color")).toBeDefined();
      geometry.dispose();
    }
    expect(model.layers.plinth).toBeDefined();
    expect(bounds.min.x).toBeGreaterThanOrEqual(-0.41);
    expect(bounds.max.x).toBeLessThanOrEqual(0.41);
    expect(bounds.min.z).toBeGreaterThanOrEqual(-0.41);
    expect(bounds.max.z).toBeLessThanOrEqual(0.41);
    expect(triangles).toBeLessThan(6000);
  });

  it.each(SIEGE_REVIEW_KINDS)("renders %s with matching 2D tier art, physical scale and disposal", kind => {
    const scene = new Scene(), model = createStructureReviewModel(scene, kind, undefined, false);
    let triangles = 0, draws = 0;
    scene.traverse(object => {
      if (!(object instanceof InstancedMesh) || object.count === 0) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (materials.every(material => material.transparent)) return;
      triangles += (object.geometry.index?.count ?? object.geometry.getAttribute("position").count) / 3 * object.count;
      draws++;
    });
    expect(triangles).toBeLessThan(9000);
    expect(draws).toBeLessThan(40);
    expect(model.bounds.min.x).toBeGreaterThan(-0.42);
    expect(model.bounds.max.x).toBeLessThan(0.42);
    expect(model.bounds.min.z).toBeGreaterThan(-0.42);
    expect(model.bounds.max.z).toBeLessThan(0.42);
    expect(model.bounds.max.y).toBeLessThan(1.35);
    expect(fortificationOverlayKindForTile({ x: 0, y: 0, terrain: "LAND", siegeBattery: { variant: kind, ownerId: "me", status: "active" } })).toBe(kind);
    const filename = `${kind.toLowerCase().replaceAll("_", "-")}-overlay.svg`;
    expect(readFileSync(new URL(`../../public/overlays/${filename}`, import.meta.url), "utf8")).toBe(siegeInstallationSvg(kind));
    const url = buildMenuArtUrl(kind)!;
    expect(url).toContain(`${filename}?v=`);
    const crop = BUILD_MENU_ART_CROP[url]!;
    expect(crop).toHaveLength(4);
    expect(crop.every(value => value >= 0 && value <= 1)).toBe(true);
    expect(crop[0] + crop[2]).toBeLessThanOrEqual(1.000001);
    expect(crop[1] + crop[3]).toBeLessThanOrEqual(1.000001);
    model.update(3000); model.dispose(); expect(scene.children).toHaveLength(0);
  });

  it("suppresses the Dread Tower halo on frozen construction and remembered poses", () => {
    const scene = new Scene(), model = createSiegeTowerOverlay(scene, 2, () => "lens");
    model.addInstance(0, 0, 0, 0, 0, "DREAD_TOWER", true);
    model.addInstance(2, 0, 0, 2, 0, "DREAD_TOWER");
    model.commit(); model.update(2500, () => ({ x: 3, y: 0 }));
    const halo = scene.getObjectByName("DREAD_TOWER:coreHalo") as InstancedMesh;
    const matrix = new Matrix4(), scale = new Vector3();
    halo.getMatrixAt(0, matrix); scale.setFromMatrixScale(matrix);
    expect(scale.length()).toBe(0);
    halo.getMatrixAt(1, matrix); scale.setFromMatrixScale(matrix);
    expect(scale.length()).toBeGreaterThan(0);
    model.dispose();
  });

  it("batches the rebuilt rig into at most six material draws and exports the same machinery", () => {
    const scene = new Scene(), model = createUmbriteExtractionRigOverlay(scene, 1000);
    for (let x = 0; x < 20; x++) model.addInstance(x, 0, 0, x, 0);
    model.commit();
    const meshes = scene.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh && child.count > 0);
    expect(meshes.length).toBeLessThanOrEqual(6);
    expect(meshes.every(mesh => mesh.count === 20)).toBe(true);
    for (const variant of [1, 2, 3]) expect(readFileSync(new URL(`../../public/overlays/umbrite-rig-overlay-${variant}.svg`, import.meta.url), "utf8")).toBe(umbriteRigSvg());
    model.dispose(); expect(scene.children).toHaveLength(0);
  });
});
