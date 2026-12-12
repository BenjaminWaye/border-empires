import { createOpenArtilleryOverlay } from "./open-artillery-overlay.js";
import { ARTILLERY_PIVOT_Y } from "./open-artillery-models.js";
import { describe, expect, it } from "vitest";
import { DoubleSide, InstancedMesh, Matrix4, Scene, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { createDistrictGeometry } from "../client-town-district/district-geometry.js";

const hits = (kind: "UMBRITE_RIG_HOUSING" | "SIEGE_HOUSING" | "BATTERY_HOUSING", x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number): number => {
  const model = createDistrictGeometry(kind, false);
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const ray = new Raycaster(new Vector3(x, y, z), new Vector3(dx, dy, dz), 0, far);
  const count = Object.values(model.layers).reduce((total, geometry) => total + ray.intersectObject(new Mesh(geometry, material)).length, 0);
  Object.values(model.layers).forEach(geometry => geometry.dispose()); material.dispose();
  return count;
};

describe("accepted open-artillery silhouettes", () => {
  it("leaves the ground in front of the Umbrite screw clear of the removed tray", () => {
    expect(hits("UMBRITE_RIG_HOUSING", -0.12, 0.035, 0.30, 0, 0, -1, 0.12)).toBe(0);
  });
  it("keeps the Siege Tower's central opening clear between its two piers", () => {
    expect(hits("SIEGE_HOUSING", 0, 0.30, 0.30, 0, 0, -1, 0.42)).toBe(0);
    expect(hits("SIEGE_HOUSING", 0.20, 0.30, 0.30, 0, 0, -1, 0.42)).toBeGreaterThan(0);
  });
  it("keeps the tower barrel above its pier capitals when firing down at a neighbouring tile", () => {
    const scene = new Scene(), model = createOpenArtilleryOverlay(scene, 1, "tower");
    const index = model.add(0, 0, 0, 0, false);
    model.aim(index, Math.PI / 2, Math.atan(ARTILLERY_PIVOT_Y.tower + 0.016)); model.commit();
    const gun = scene.getObjectByName("siege-tower-weapon-metal") as InstancedMesh;
    const matrix = new Matrix4(), point = new Vector3(); gun.getMatrixAt(0, matrix);
    const positions = gun.geometry.getAttribute("position");
    let intrusions = 0;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(matrix);
      if (Math.abs(point.x) > 0.13 && Math.abs(point.x) < 0.28 && point.z > -0.12 && point.z < 0.08 && point.y < 0.76) intrusions++;
    }
    expect(intrusions).toBe(0); model.dispose();
  });

  it("keeps the battery's forward centre open instead of filling it with a pedestal", () => {
    expect(hits("BATTERY_HOUSING", 0, 0.14, 0.12, 0, 0, 1, 0.20)).toBe(0);
  });
});

it("animates the battery targeting head without reuploading static architecture", () => {
  const scene = new Scene(), model = createOpenArtilleryOverlay(scene, 2, "battery");
  const index = model.add(0, 0, 0, 0, false); model.commit();
  const frame = scene.getObjectByName("siege-battery-frame-metal") as InstancedMesh;
  const sensor = scene.getObjectByName("siege-battery-sensor-metal") as InstancedMesh;
  const frameVersion = frame.instanceMatrix.version, sensorVersion = sensor.instanceMatrix.version;
  model.sensor(index, 1.5); model.commit();
  expect(frame.instanceMatrix.version).toBe(frameVersion);
  expect(sensor.instanceMatrix.version).toBeGreaterThan(sensorVersion);
  expect(model.add(1, 0, 0, 0, true)).toBe(1);
  expect(model.add(2, 0, 0, 0, false)).toBe(-1);
  model.commit();
  expect(frame.count).toBe(2); expect(sensor.count).toBe(2);
  model.dispose(); expect(scene.children).toHaveLength(0);
});
