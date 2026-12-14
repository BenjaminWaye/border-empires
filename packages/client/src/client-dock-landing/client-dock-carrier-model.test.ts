import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { buildCarrierHull, buildCarrierRamp } from "./client-dock-carrier-model.js";

describe("dock carrier model", () => {
  it("merges every part into finite geometry", () => {
    for (const [key, geometry] of [...Object.entries(buildCarrierHull()), ...Object.entries(buildCarrierRamp())]) {
      const positions = Array.from(geometry.getAttribute("position").array);
      expect(positions.length, key).toBeGreaterThan(0);
      expect(positions.every(Number.isFinite), key).toBe(true);
    }
  });

  it("leaves both marine lanes through the bay clear of every hull part", () => {
    // landingMarinePose walks marines out in two files at x = ±0.055 from z ≈ 0.19 to the ramp at z = 0.30;
    // they stand in the bay from just ahead of the tower. Rays catch a part spanning the bay even when none
    // of its vertices fall inside it.
    const material = new MeshBasicMaterial({ side: DoubleSide });
    const meshes = Object.values(buildCarrierHull()).map((geometry) => new Mesh(geometry, material));
    const ray = new Raycaster();
    for (const x of [-0.055, 0.055]) {
      for (const y of [0.065, 0.1, 0.15]) {
        ray.set(new Vector3(x, y, -0.18), new Vector3(0, 0, 1));
        ray.far = 0.5;
        expect(ray.intersectObjects(meshes, false).map((hit) => hit.point.z.toFixed(3)), `lane x=${x} y=${y}`).toEqual([]);
      }
    }
    // And nothing hangs low over the deck anywhere in the bay.
    for (let z = -0.18; z <= 0.3; z += 0.03) {
      for (const x of [-0.12, -0.055, 0, 0.055, 0.12]) {
        ray.set(new Vector3(x, 0.056, z), new Vector3(0, 1, 0));
        ray.far = 0.1;
        expect(ray.intersectObjects(meshes, false), `column x=${x} z=${z.toFixed(2)}`).toEqual([]);
      }
    }
  });
});
