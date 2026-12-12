import { DISTRICT_BASE_LIFT } from "../client-town-district/district-catalog.js";
import { Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type MeshBasicMaterial, type Scene, type Texture } from "three";
import { createDistrictGeometryFromModel, type DistrictGeometry } from "../client-town-district/district-geometry.js";
import { createDistrictMaterials } from "../client-town-district/district-materials.js";
import { createSiegeChannelMaterial } from "../client-siege-fire-animation/siege-channel-material.js";
import { ARTILLERY_PARK_PITCH, ARTILLERY_PIVOT_Y, buildArtilleryFoundation, buildArtilleryFrame, buildArtillerySaddle, buildArtillerySensor, buildArtilleryWeapon, type ArtilleryKind } from "./open-artillery-models.js";

export type OpenArtilleryOverlay = {
  readonly add: (x: number, y: number, z: number, yaw: number, frozen: boolean) => number;
  readonly aim: (index: number, yaw: number, pitch: number) => void;
  readonly turnFrame: (index: number, yaw: number) => void;
  readonly sensor: (index: number, spin: number) => void;
  /** Firing reaction on top of the current aim (client-siege-fire-animation/): the gun
   * slides back `slide` along its bore and pitches up `pitchKick` on the trunnion; the
   * tower's channel glows by `charge` with packets at `packetPhase`. Undefined restores rest. */
  readonly fire: (index: number, pose: ArtilleryFirePose | undefined) => void;
  readonly clear: () => void;
  readonly commit: () => void;
  readonly dispose: () => void;
};
export type ArtilleryFirePose = { readonly slide: number; readonly pitchKick: number; readonly charge: number; readonly packetPhase: number };
type Component = { dirty: boolean; readonly kind: "foundation" | "frame" | "saddle" | "weapon" | "cylinders" | "sensor"; readonly geometry: DistrictGeometry; readonly meshes: readonly InstancedMesh[] };
type Placement = { readonly x: number; readonly y: number; readonly z: number; readonly frozen: boolean; frameYaw: number; aimYaw: number; aimPitch: number; firing: boolean };
const Y_AXIS = new Vector3(0, 1, 0), X_AXIS = new Vector3(1, 0, 0);

/** Bounded per-tile instance buffers, one merged mesh per material/component.
 * Separate gun and saddle pivots preserve traverse, pitch and frozen poses. */
export const createOpenArtilleryOverlay = (scene: Scene, maxTiles: number, kind: ArtilleryKind, envMap?: Texture): OpenArtilleryOverlay => {
  const capacity = Math.max(1, Math.floor(maxTiles));
  const materials = createDistrictMaterials(envMap);
  const group = new Group(); group.name = kind === "battery" ? "siege-machine-overlay" : "siege-artillery-overlay"; scene.add(group);
  const states = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  // [glow intensity, packet phase] per instance for the tower's accelerator channel.
  const charges = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  const channelMaterial = kind === "tower" ? createSiegeChannelMaterial(materials.layers.glow as MeshBasicMaterial) : undefined;
  const components: Component[] = [];
  for (const part of ["foundation", "frame", "saddle", "weapon", "cylinders", "sensor"] as const) {
    const geometry = createDistrictGeometryFromModel(t => {
      if (part === "foundation") buildArtilleryFoundation(t);
      if (part === "frame") buildArtilleryFrame(t, kind);
      if (part === "saddle") buildArtillerySaddle(t, kind);
      if (part === "weapon") buildArtilleryWeapon(t, kind, "gun");
      if (part === "cylinders") buildArtilleryWeapon(t, kind, "cylinders");
      if (part === "sensor") buildArtillerySensor(t);
    });
    const meshes: InstancedMesh[] = [];
    for (const [layer, geo] of Object.entries(geometry.layers)) {
      if (layer !== "body" && layer !== "metal" && layer !== "glow" && layer !== "plinth") continue;
      geo.setAttribute("districtState", states);
      const channel = part === "weapon" && layer === "glow" ? channelMaterial : undefined;
      if (channel) geo.setAttribute("siegeCharge", charges);
      const mesh = new InstancedMesh(geo, channel ?? (layer === "metal" ? materials.monumentMetal : materials.layers[layer]), capacity);
      mesh.name = `siege-${kind}-${part}-${layer}`;
      mesh.castShadow = layer !== "glow"; mesh.receiveShadow = mesh.castShadow;
      mesh.customDepthMaterial = materials.depth; mesh.frustumCulled = false; mesh.count = 0;
      group.add(mesh); meshes.push(mesh);
    }
    components.push({ kind: part, geometry, meshes, dirty: true });
  }
  const placements: Placement[] = [];
  let stateDirty = false;
  const matrix = new Matrix4(), position = new Vector3(), scale = new Vector3(1, 1, 1);
  const yawRotation = new Quaternion(), pitchRotation = new Quaternion(), rotation = new Quaternion(), recoil = new Vector3();
  const write = (component: Component, index: number, yaw: number, pitch = 0, slide = 0): void => {
    const item = placements[index]; if (!item) return;
    component.dirty = true;
    yawRotation.setFromAxisAngle(Y_AXIS, yaw); pitchRotation.setFromAxisAngle(X_AXIS, pitch);
    rotation.multiplyQuaternions(yawRotation, pitchRotation);
    position.set(item.x, item.y + DISTRICT_BASE_LIFT, item.z);
    if (component.kind === "weapon" || component.kind === "cylinders" || component.kind === "saddle") position.y += ARTILLERY_PIVOT_Y[kind];
    if (slide !== 0) position.add(recoil.set(0, 0, -slide).applyQuaternion(rotation));
    if (component.kind === "sensor") {
      position.x += Math.cos(item.frameYaw) * 0.10 - Math.sin(item.frameYaw) * 0.245;
      position.z += -Math.sin(item.frameYaw) * 0.10 - Math.cos(item.frameYaw) * 0.245;
      position.y += kind === "tower" ? 0.30 : 0.27;
    }
    scale.set(1, 1, 1);
    if (kind === "tower" && component.kind === "weapon") scale.set(1.35, 1.25, 1.05);
    if (kind === "tower" && component.kind === "saddle") scale.x = 1.35;
    matrix.compose(position, rotation, scale);
    for (const mesh of component.meshes) mesh.setMatrixAt(index, matrix);
  };
  const firingCharges: number[] = [];
  const flush = (): void => {
    if (stateDirty) { states.needsUpdate = true; stateDirty = false; }
    if (firingCharges.length > 0) {
      charges.clearUpdateRanges();
      for (const index of firingCharges) charges.addUpdateRange(index * 2, 2);
      charges.needsUpdate = true; firingCharges.length = 0;
    }
    for (const component of components) {
      for (const mesh of component.meshes) {
        const changedCount = mesh.count !== placements.length;
        mesh.count = placements.length;
        if (!component.dirty && !changedCount) continue;
        mesh.instanceMatrix.clearUpdateRanges();
        if (mesh.count === 0) continue;
        mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16); mesh.instanceMatrix.needsUpdate = true;
      }
      component.dirty = false;
    }
  };
  return {
    add: (x, y, z, yaw, frozen) => {
      if (placements.length >= capacity) return -1;
      const index = placements.length;
      placements.push({ x, y, z, frozen, frameYaw: yaw, aimYaw: yaw, aimPitch: ARTILLERY_PARK_PITCH[kind], firing: false });
      states.setXY(index, frozen ? 0 : 1, 1000); stateDirty = true;
      if (charges.getX(index) !== 0) { charges.setXY(index, 0, 0); firingCharges.push(index); }
      const gun = (part: Component): boolean => part.kind === "weapon" || part.kind === "cylinders";
      for (const component of components) write(component, index, component.kind === "foundation" ? 0 : yaw, gun(component) ? ARTILLERY_PARK_PITCH[kind] : 0);
      return index;
    },
    aim: (index, yaw, pitch) => {
      const item = placements[index]; if (item) { item.aimYaw = yaw; item.aimPitch = pitch; }
      for (const component of components) {
        if (component.kind === "weapon" || component.kind === "cylinders") write(component, index, yaw, pitch);
        if (component.kind === "saddle") write(component, index, yaw);
      }
    },
    turnFrame: (index, yaw) => {
      const item = placements[index]; if (!item) return;
      item.frameYaw = yaw;
      for (const component of components) if (component.kind === "frame" || component.kind === "sensor") write(component, index, yaw);
    },
    sensor: (index, spin) => {
      const item = placements[index]; if (!item || item.frozen) return;
      const component = components.find(part => part.kind === "sensor")!;
      write(component, index, item.frameYaw + spin);
    },
    fire: (index, pose) => {
      const item = placements[index]; if (!item || item.frozen || (!pose && !item.firing)) return;
      item.firing = pose !== undefined;
      const weapon = components.find(part => part.kind === "weapon")!;
      write(weapon, index, item.aimYaw, item.aimPitch - (pose?.pitchKick ?? 0), pose?.slide ?? 0);
      if (channelMaterial) { charges.setXY(index, pose?.charge ?? 0, pose?.packetPhase ?? 0); firingCharges.push(index); }
    },
    clear: () => { placements.length = 0; for (const component of components) for (const mesh of component.meshes) mesh.count = 0; },
    commit: flush,
    dispose: () => {
      scene.remove(group);
      for (const component of components) {
        for (const mesh of component.meshes) mesh.dispose();
        for (const geo of Object.values(component.geometry.layers)) geo.dispose();
      }
      materials.dispose(); channelMaterial?.dispose(); placements.length = 0;
    }
  };
};
