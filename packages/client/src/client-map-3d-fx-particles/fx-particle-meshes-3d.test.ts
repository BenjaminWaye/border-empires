import { describe, expect, it } from "vitest";
import { AdditiveBlending, InstancedMesh, NormalBlending, type ShaderMaterial } from "three";
import { createFxParticleSim } from "../client-fx-physics/fx-particle-sim.js";
import { createFxParticleMeshes3D, createFxParticleShared3D } from "./fx-particle-meshes-3d.js";

describe("3D fx particle meshes", () => {
  it("draws every glow instance twice: a normal-blended underlay first, then the additive glow", () => {
    const shared = createFxParticleShared3D();
    const meshes = createFxParticleMeshes3D(shared, { debris: 0, glow: 2, smoke: 0 });
    const sim = createFxParticleSim(4);
    sim.emit({ kind: "fire", x: 0, y: 0.5, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 0.3, color: [0.48, 0.23, 1] });
    sim.step(0.1);
    meshes.sync(sim);
    const glow = meshes.group.children.find((child) => child instanceof InstancedMesh && Array.isArray(child.material)) as InstancedMesh;
    const materials = glow.material as ShaderMaterial[];
    expect(materials.map((material) => material.blending)).toEqual([NormalBlending, AdditiveBlending]);
    expect(materials[0]!.defines).toHaveProperty("FX_UNDERLAY");
    expect(glow.geometry.groups.map((group) => group.materialIndex)).toEqual([0, 1]);
    expect(glow.count).toBe(1);
    meshes.dispose();
    shared.dispose();
  });
});
