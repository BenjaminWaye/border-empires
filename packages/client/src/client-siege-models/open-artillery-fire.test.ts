import { describe, expect, it } from "vitest";
import { InstancedBufferAttribute, InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import { SIEGE_AIM_DURATION_MS } from "../client-battle-overlay/client-siege-bombardment.js";
import { createSiegeMachineOverlay } from "../client-map-3d-siege-machine-overlay.js";
import { createSiegeTowerOverlay } from "../client-map-3d-siege-tower-overlay.js";
import { SIEGE_FIRE_TIMING, type SiegeFireSource } from "../client-siege-fire-animation/siege-fire-curves.js";
import { createOpenArtilleryOverlay } from "./open-artillery-overlay.js";

const positionOf = (mesh: InstancedMesh, index: number): Vector3 => {
  const matrix = new Matrix4(); mesh.getMatrixAt(index, matrix);
  return new Vector3().setFromMatrixPosition(matrix);
};
const fireSource = (firedAtMs: number, x: number, y: number): SiegeFireSource => ({
  state: { siegeAimOverrides: new Map([[`${x},${y}`, { expiresAt: firedAtMs + SIEGE_AIM_DURATION_MS }]]) },
  keyFor: (tx, ty) => `${tx},${ty}`
});

describe("siege firing recoil", () => {
  it("slides only the firing battery's gun back through its fixed recoil cylinders, then restores it", () => {
    const scene = new Scene(), overlay = createSiegeMachineOverlay(scene, 2);
    overlay.addInstance(0, 0, 0, 3, 4, 0); overlay.addInstance(5, 0, 0, 9, 9, 0); overlay.commit();
    const gun = scene.getObjectByName("siege-battery-weapon-metal") as InstancedMesh;
    const cylinders = scene.getObjectByName("siege-battery-cylinders-metal") as InstancedMesh;
    const frame = scene.getObjectByName("siege-battery-frame-metal") as InstancedMesh;
    const rest = positionOf(gun, 0), otherRest = positionOf(gun, 1), cylinderRest = positionOf(cylinders, 0);
    const frameVersion = frame.instanceMatrix.version;
    const fire = fireSource(1000, 3, 4);
    overlay.tick(1000 + (SIEGE_FIRE_TIMING.SIEGE_BATTERY.fireAtSec + 0.05) * 1000, fire);
    const kicked = positionOf(gun, 0);
    // Faces +z (south): the recoil runs back along -z.
    expect(rest.z - kicked.z).toBeGreaterThan(0.08);
    expect(positionOf(gun, 1).distanceTo(otherRest)).toBeLessThan(1e-9);
    expect(positionOf(cylinders, 0).distanceTo(cylinderRest)).toBeLessThan(1e-9);
    expect(frame.instanceMatrix.version).toBe(frameVersion);
    // Override expired: back to the exact rest pose.
    overlay.tick(1000 + SIEGE_AIM_DURATION_MS + 1, fire);
    expect(positionOf(gun, 0).distanceTo(rest)).toBeLessThan(1e-9);
    overlay.dispose();
  });

  it("leaves a fogged (frozen) battery still", () => {
    const scene = new Scene(), overlay = createSiegeMachineOverlay(scene, 1);
    overlay.addInstance(0, 0, 0, 3, 4, 0, true); overlay.commit();
    const gun = scene.getObjectByName("siege-battery-weapon-metal") as InstancedMesh;
    const rest = positionOf(gun, 0);
    overlay.tick(1000 + (SIEGE_FIRE_TIMING.SIEGE_BATTERY.fireAtSec + 0.05) * 1000, fireSource(1000, 3, 4));
    expect(positionOf(gun, 0).distanceTo(rest)).toBeLessThan(1e-9);
    overlay.dispose();
  });

  it("surges the tower's channel glow per instance and clears it on rest", () => {
    const scene = new Scene(), model = createOpenArtilleryOverlay(scene, 2, "tower");
    model.add(0, 0, 0, 0, false); model.add(1, 0, 0, 0, false); model.commit();
    const glow = scene.getObjectByName("siege-tower-weapon-glow") as InstancedMesh;
    const charge = glow.geometry.getAttribute("siegeCharge") as InstancedBufferAttribute;
    model.fire(1, { slide: 0.04, pitchKick: 0.1, charge: 2.5, packetPhase: 3 }); model.commit();
    expect(charge.getX(1)).toBe(2.5);
    expect(charge.getX(0)).toBe(0);
    model.fire(1, undefined); model.commit();
    expect(charge.getX(1)).toBe(0);
    model.dispose();
  });

  it("swells the Dread core while it charges and lets it settle afterwards", () => {
    const scene = new Scene(), overlay = createSiegeTowerOverlay(scene, 1, () => "lens");
    overlay.addInstance(0, 0, 0, 3, 4, "DREAD_TOWER"); overlay.commit();
    const core = scene.getObjectByName("DREAD_TOWER:core") as InstancedMesh;
    const scaleOf = (): number => { const m = new Matrix4(); core.getMatrixAt(0, m); return new Vector3().setFromMatrixScale(m).x; };
    const fire = fireSource(1000, 3, 4);
    overlay.update(1000, undefined, fire);
    const idle = scaleOf();
    overlay.update(1000 + SIEGE_FIRE_TIMING.DREAD_TOWER.fireAtSec * 1000, undefined, fire);
    expect(scaleOf()).toBeGreaterThan(idle * 1.2);
    overlay.update(1000 + SIEGE_AIM_DURATION_MS + 1, undefined, fire);
    expect(scaleOf()).toBeCloseTo(idle, 9);
    overlay.dispose();
  });
});
