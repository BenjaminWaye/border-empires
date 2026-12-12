import { createSiegeTowerOverlay } from "../client-map-3d-siege-tower-overlay.js";
import { createSiegeMachineOverlay } from "../client-map-3d-siege-machine-overlay.js";
import { SHAPES } from "../client-map-3d-siege-tower-pieces.js";
import { describe, expect, it } from "vitest";
import { DoubleSide, InstancedMesh, Mesh, MeshBasicMaterial, Raycaster, Scene, Texture, Vector3 } from "three";
import { createDistrictGeometry } from "../client-town-district/district-geometry.js";
import { createDistrictGeometryFromModel } from "../client-town-district/district-geometry.js";
import { buildArtilleryWeapon } from "./open-artillery-models.js";

// Physical assembly checks found during the multi-angle art review.
describe("installation mechanical assembly", () => {
  it("owns battery materials per overlay so previews cannot retain another scene's environment", () => {
    const firstScene = new Scene(), secondScene = new Scene();
    const firstTexture = new Texture(), secondTexture = new Texture();
    const first = createSiegeMachineOverlay(firstScene, 1, firstTexture);
    const second = createSiegeMachineOverlay(secondScene, 1, secondTexture);
    const a = firstScene.getObjectByName("siege-battery-frame-metal") as InstancedMesh;
    const b = secondScene.getObjectByName("siege-battery-frame-metal") as InstancedMesh;
    expect(a.material).not.toBe(b.material);
    expect(a.geometry).not.toBe(b.geometry);
    expect("envMap" in b.material && b.material.envMap).toBe(secondTexture);
    first.dispose(); second.dispose(); firstTexture.dispose(); secondTexture.dispose();
  });

  it("joins the rig shaft to its drive bridge without an air gap", () => {
    const model = createDistrictGeometry("UMBRITE_RIG_HOUSING", false);
    const material = new MeshBasicMaterial({ side: DoubleSide });
    const mesh = new Mesh(model.layers.metal!, material);
    const ray = new Raycaster(new Vector3(-0.055, 0.356, 0.015), new Vector3(1, 0, 0), 0, 0.06);
    expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
    Object.values(model.layers).forEach(geometry => geometry.dispose()); material.dispose();
  });

  it("seats tower service plates against their tapered casing", () => {
    const model = createDistrictGeometry("DREAD_HOUSING", false);
    const material = new MeshBasicMaterial({ side: DoubleSide });
    const mesh = new Mesh(model.layers.metal!, material);
    const ray = new Raycaster(new Vector3(0, 0.24, 0.195), new Vector3(0, 0, -1), 0, 0.012);
    expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
    Object.values(model.layers).forEach(geometry => geometry.dispose()); material.dispose();
  });

  it("keeps the fixed Dread crown below the moving containment-ring envelope", () => {
    const model = createDistrictGeometry("DREAD_HOUSING", false);
    const shape = SHAPES.DREAD_TOWER;
    const lowestRing = shape.emitterY - Math.max(...shape.rings.map(ring => ring.radius * (Math.sin(ring.tilt) + 0.06)));
    expect(model.height + 0.016).toBeLessThan(lowestRing);
    Object.values(model.layers).forEach(geometry => geometry.dispose());
  });

  it.each(["battery", "tower"] as const)("keeps the %s muzzle open with its breech recessed behind it", kind => {
    const model = createDistrictGeometryFromModel(t => buildArtilleryWeapon(t, kind));
    const material = new MeshBasicMaterial({ side: DoubleSide });
    const meshes = [model.layers.body, model.layers.metal].flatMap(geometry => geometry ? [new Mesh(geometry, material)] : []);
    const ray = new Raycaster(new Vector3(0, 0, 0.36), new Vector3(0, 0, -1), 0, 0.20);
    expect(ray.intersectObjects(meshes)).toHaveLength(0);
    ray.far = 0.40;
    expect(ray.intersectObjects(meshes).length).toBeGreaterThan(0);
    Object.values(model.layers).forEach(geometry => geometry.dispose()); material.dispose();
  });
});

it("releases native siege instance buffers when replacing models on the same renderer", () => {
  const scene = new Scene(), model = createSiegeTowerOverlay(scene, 2, () => "lens");
  model.addInstance(0, 0, 0, 0, 0, "DREAD_TOWER"); model.commit();
  const nativeSlots = scene.children.filter((object): object is InstancedMesh => object instanceof InstancedMesh && object.name.startsWith("DREAD_TOWER:"));
  expect(nativeSlots.length).toBeGreaterThan(0);
  let released = 0;
  for (const mesh of nativeSlots) mesh.addEventListener("dispose", () => { released++; });
  model.dispose();
  expect(released).toBe(nativeSlots.length);
  expect(scene.children).toHaveLength(0);
});
