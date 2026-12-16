import {
  Color,
  DodecahedronGeometry,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type ShaderMaterial
} from "three";
import { isVisible, particleVisual, type FxParticleKind, type FxParticleSim } from "../client-fx-physics/fx-particle-sim.js";
import { createFxBillboardMaterial } from "./fx-billboard-material.js";

// Draws one effect instance's particle sim (client-fx-physics/) in the
// true-3D map: lit, tumbling rock chunks for debris, additive glowing
// billboards for fire and sparks, and alpha-blended billboards for smoke.
// One InstancedMesh per family. The glow mesh draws its instances twice
// (geometry groups): a darker normal-blended underlay, then the additive glow,
// so hues stay readable on bright ground (fx-billboard-material.ts). A whole
// explosion costs four draw calls.
//
// Materials and the debris geometry are shared across every instance of a
// layer (FxParticleShared3D); each instance owns only its meshes and the
// billboard geometry carrying its per-particle opacity attribute.

export type FxParticleShared3D = {
  readonly debrisGeometry: DodecahedronGeometry;
  readonly debrisMaterial: MeshStandardMaterial;
  readonly glowMaterial: ShaderMaterial;
  readonly glowUnderlayMaterial: ShaderMaterial;
  readonly smokeMaterial: ShaderMaterial;
  readonly dispose: () => void;
};

export const createFxParticleShared3D = (): FxParticleShared3D => {
  const debrisGeometry = new DodecahedronGeometry(1, 0);
  const debrisMaterial = new MeshStandardMaterial({ roughness: 0.92, metalness: 0, flatShading: true });
  const glowMaterial = createFxBillboardMaterial("additive");
  const glowUnderlayMaterial = createFxBillboardMaterial("underlay");
  const smokeMaterial = createFxBillboardMaterial("normal");
  return {
    debrisGeometry,
    debrisMaterial,
    glowMaterial,
    glowUnderlayMaterial,
    smokeMaterial,
    dispose: () => {
      debrisGeometry.dispose();
      debrisMaterial.dispose();
      glowMaterial.dispose();
      glowUnderlayMaterial.dispose();
      smokeMaterial.dispose();
    }
  };
};

export type FxParticleCapacity = Readonly<Record<"debris" | "glow" | "smoke", number>>;

/** Which mesh family a particle kind is drawn with. */
export const meshFamilyFor = (kind: FxParticleKind): keyof FxParticleCapacity =>
  kind === "debris" ? "debris" : kind === "smoke" ? "smoke" : "glow";

/** Counts particles by mesh family so an instance's meshes are sized exactly once, after scripting. */
export const capacityFor = (sim: FxParticleSim): FxParticleCapacity => {
  const capacity = { debris: 0, glow: 0, smoke: 0 };
  for (const particle of sim.particles()) capacity[meshFamilyFor(particle.kind)] += 1;
  return capacity;
};

export type FxParticleMeshes3D = {
  readonly group: Group;
  /** Writes every visible particle's transform, colour and opacity into the meshes. */
  readonly sync: (sim: FxParticleSim) => void;
  readonly dispose: () => void;
};

const WHITE = new Color(1, 1, 1);

type BillboardMesh = { readonly mesh: InstancedMesh; readonly alpha: InstancedBufferAttribute };

/** Several materials draw every instance once each, in order (one geometry group per material). */
const createBillboardMesh = (material: ShaderMaterial | ShaderMaterial[], capacity: number, renderOrder: number): BillboardMesh => {
  const geometry = new PlaneGeometry(1, 1);
  if (Array.isArray(material)) {
    const indexCount = geometry.index?.count ?? 6;
    material.forEach((_, index) => geometry.addGroup(0, indexCount, index));
  }
  const alpha = new InstancedBufferAttribute(new Float32Array(Math.max(1, capacity)), 1);
  alpha.setUsage(DynamicDrawUsage);
  geometry.setAttribute("aAlpha", alpha);
  const mesh = new InstancedMesh(geometry, material, Math.max(1, capacity));
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  // Allocate instanceColor up front so the first compiled program already has instancing colour.
  mesh.setColorAt(0, WHITE);
  mesh.count = 0;
  return { mesh, alpha };
};

export const createFxParticleMeshes3D = (shared: FxParticleShared3D, capacity: FxParticleCapacity): FxParticleMeshes3D => {
  const group = new Group();
  const debris = new InstancedMesh(shared.debrisGeometry, shared.debrisMaterial, Math.max(1, capacity.debris));
  debris.instanceMatrix.setUsage(DynamicDrawUsage);
  debris.frustumCulled = false;
  debris.setColorAt(0, WHITE);
  debris.count = 0;
  const smoke = createBillboardMesh(shared.smokeMaterial, capacity.smoke, 1);
  const glow = createBillboardMesh([shared.glowUnderlayMaterial, shared.glowMaterial], capacity.glow, 2);
  group.add(debris, smoke.mesh, glow.mesh);

  const matrix = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3();
  const rotation = new Quaternion();
  const axis = new Vector3(0.6, 0.3, 0.74).normalize();
  const noRotation = new Quaternion();
  const color = new Color();

  const sync = (sim: FxParticleSim): void => {
    let debrisCount = 0;
    let smokeCount = 0;
    let glowCount = 0;
    for (const particle of sim.particles()) {
      if (!isVisible(particle)) continue;
      const visual = particleVisual(particle);
      color.setRGB(visual.r, visual.g, visual.b, SRGBColorSpace);
      position.set(particle.x, particle.y, particle.z);
      const family = meshFamilyFor(particle.kind);
      if (family === "debris") {
        if (debrisCount >= capacity.debris) continue;
        // Chunks shrink away instead of fading: they are opaque, lit rock.
        const radius = visual.radius * Math.sqrt(Math.max(0, visual.opacity));
        scale.setScalar(Math.max(1e-4, radius));
        rotation.setFromAxisAngle(axis, particle.rotation);
        debris.setMatrixAt(debrisCount, matrix.compose(position, rotation, scale));
        debris.setColorAt(debrisCount, color);
        debrisCount += 1;
        continue;
      }
      const target = family === "smoke" ? smoke : glow;
      const index = family === "smoke" ? smokeCount : glowCount;
      if (index >= target.alpha.count) continue;
      scale.setScalar(Math.max(1e-4, visual.radius));
      target.mesh.setMatrixAt(index, matrix.compose(position, noRotation, scale));
      target.mesh.setColorAt(index, color);
      target.alpha.setX(index, visual.opacity);
      if (family === "smoke") smokeCount += 1;
      else glowCount += 1;
    }
    debris.count = debrisCount;
    smoke.mesh.count = smokeCount;
    glow.mesh.count = glowCount;
    for (const mesh of [debris, smoke.mesh, glow.mesh]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    smoke.alpha.needsUpdate = true;
    glow.alpha.needsUpdate = true;
  };

  const dispose = (): void => {
    smoke.mesh.geometry.dispose();
    glow.mesh.geometry.dispose();
    debris.dispose();
    smoke.mesh.dispose();
    glow.mesh.dispose();
  };

  return { group, sync, dispose };
};
