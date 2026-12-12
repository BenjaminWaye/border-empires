import { createOpenArtilleryOverlay } from "./client-siege-models/open-artillery-overlay.js";
import { ARTILLERY_PARK_PITCH } from "./client-siege-models/open-artillery-models.js";
import { siegeFireElapsedSec, siegeTowerFirePose, type SiegeFireSource, type SiegeTowerFirePose } from "./client-siege-fire-animation/siege-fire-curves.js";
import { towerFireArtilleryPose, towerFireScale } from "./client-siege-fire-animation/siege-tower-fire-pose.js";
import { createDistrictOverlay } from "./client-town-district/district-overlay.js";
// Merged twin-pier artillery for the Siege Tower and a dedicated Dread reactor,
// sharing native targeting and battle beams.
//
// Native battle lookup aims the Siege Tower's accelerator and Dread Tower's
// containment core. Rotation mode keeps the architecture parked, or turns the
// complete structure. Dedicated beam buffers retain per-tile fading.
//
// The write path follows the ambaric-transformer overlay: matrices are appended per
// addInstance (recording each piece's base slot index in `bases`), commit()
// publishes counts, and update() rewrites the touched slices of the per-piece
// buffers through those recorded bases.

import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Material,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Scene,
  SphereGeometry,
  Texture,
  TorusGeometry,
  Vector3
} from "three";
import { applyBuildingEnvMap } from "./client-map-3d-building-envmap/client-map-3d-building-envmap.js";
import { SIEGE_TOWER_PALETTES, type SiegeTowerPalette, type SiegeTowerVariant } from "./client-map-3d-siege-tower-palette.js";
import { PIECE_SPECS_BY_VARIANT, SHAPES, type TowerShape } from "./client-map-3d-siege-tower-pieces.js";
import { approach, siegeTowerAim, turnToward } from "./client-map-3d-siege-tower-aim.js";
import type { SiegeTowerRotationMode } from "./client-siege-tower-rotation-mode.js";

export type SiegeTowerBattleTarget = { readonly x: number; readonly y: number };

export type SiegeTowerOverlay = {
  readonly clear: () => void;
  readonly addInstance: (sceneX: number, sceneZ: number, surfaceY: number, worldTileX: number, worldTileY: number, variant: SiegeTowerVariant, frozen?: boolean) => void;
  readonly commit: () => void;
  /** Aims every tower at `battleTargetFor(its world tile)` and returns the
   * battle tiles towers are beaming this frame (see siegeTowerBattleTargetFor). */
  readonly update: (nowMs: number, battleTargetFor?: (worldTileX: number, worldTileY: number) => SiegeTowerBattleTarget | undefined, fire?: SiegeFireSource) => ReadonlyArray<SiegeTowerBattleTarget>;
  /** Whether any real siege tower is currently on the map. Tower-caused
   * effects (the pop-up-marine "kill shot") are gated on update()'s returned
   * beamed battles instead, which are empty when no tower is on the map. */
  readonly hasInstances: () => boolean;
  readonly dispose: () => void;
};

const PLATFORM_Y = 0.48;
const BRACE_LOW_Y = 0.14;
const BRACE_HIGH_Y = 0.40;

const Y_AXIS = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);

type Slot = { mesh: InstancedMesh; count: number; cap: number };

export const createSiegeTowerOverlay = (
  scene: Scene,
  maxTiles: number,
  rotationMode: () => SiegeTowerRotationMode,
  buildingEnvironmentTexture?: Texture
): SiegeTowerOverlay => {
  const CAP = Math.min(64, Math.max(1, Math.floor(maxTiles)));
  const housing = createDistrictOverlay(scene, CAP, buildingEnvironmentTexture);
  const artillery = createOpenArtilleryOverlay(scene, CAP, "tower", buildingEnvironmentTexture);

  // ─── Materials ──────────────────────────────────────────────────────
  const materials: Material[] = [];
  type PaletteMats = {
    iron: MeshStandardMaterial;
    ironDark: MeshStandardMaterial;
    brass: MeshStandardMaterial;
    brassBright: MeshStandardMaterial;
    brassDark: MeshStandardMaterial;
    lens: MeshStandardMaterial;
    halo: MeshBasicMaterial;
    sky: MeshBasicMaterial;
    beam: MeshBasicMaterial;
    beamCore: MeshBasicMaterial;
  };
  const makePaletteMats = (pal: SiegeTowerPalette): PaletteMats => {
    const iron = new MeshStandardMaterial({ color: pal.iron, roughness: 0.5, metalness: 0.7, flatShading: true });
    const ironDark = new MeshStandardMaterial({ color: pal.ironDark, roughness: 0.55, metalness: 0.65, flatShading: true });
    const brass = new MeshStandardMaterial({ color: pal.brass, roughness: 0.4, metalness: 0.85, flatShading: true });
    const brassBright = new MeshStandardMaterial({ color: pal.brassBright, roughness: 0.32, metalness: 0.9, flatShading: true });
    const brassDark = new MeshStandardMaterial({ color: pal.brassDark, roughness: 0.5, metalness: 0.8, flatShading: true });
    const lens = new MeshStandardMaterial({ color: pal.lensCore, emissive: pal.lensEmissive, emissiveIntensity: 0.65, roughness: 0.18, metalness: 0.15, flatShading: false });
    const halo = new MeshBasicMaterial({ toneMapped: false, color: pal.halo, transparent: true, opacity: 0.16, blending: AdditiveBlending, depthWrite: false });
    const sky = new MeshBasicMaterial({ toneMapped: false, color: pal.beamViolet, transparent: true, opacity: 0.1, blending: AdditiveBlending, depthWrite: false });
    const beam = new MeshBasicMaterial({ toneMapped: false, color: pal.beamViolet, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const beamCore = new MeshBasicMaterial({ toneMapped: false, color: pal.beamCyan, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    for (const m of [iron, ironDark, brass, brassBright, brassDark, lens]) applyBuildingEnvMap(m, buildingEnvironmentTexture);
    const mats: PaletteMats = { iron, ironDark, brass, brassBright, brassDark, lens, halo, sky, beam, beamCore };
    materials.push(iron, ironDark, brass, brassBright, brassDark, lens, halo, sky, beam, beamCore);
    return mats;
  };

  const matsOf: Record<SiegeTowerVariant, PaletteMats> = {
    SIEGE_TOWER: makePaletteMats(SIEGE_TOWER_PALETTES.SIEGE_TOWER),
    DREAD_TOWER: makePaletteMats(SIEGE_TOWER_PALETTES.DREAD_TOWER)
  };
  const matFor = (variant: SiegeTowerVariant, key: string): Material => {
    const mats = matsOf[variant];
    switch (key) {
      case "barrel":
      case "base": return mats.iron;
      case "pylon": return mats.iron;
      case "core": return mats.lens;
      case "leg":
      case "brace":
      case "platform": return mats.ironDark;
      case "ringOuter":
      case "ringA":
      case "ringC": return mats.brass;
      case "ringInner":
      case "ringB":
      case "ringD": return mats.brassBright;
      case "rim": return mats.brassDark;
      case "lens": return mats.lens;
      case "halo":
      case "coreHalo": return mats.halo;
      case "sky": return mats.sky;
      case "beam": return mats.beam;
      case "beamCore": return mats.beamCore;
      default: return mats.iron;
    }
  };

  // ─── Geometries (unit-sized, scaled per variant in the matrix) ──────
  const geometries: BufferGeometry[] = [];
  const geo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const unitBox = geo(new BoxGeometry(1, 1, 1));
  const sharedGeo: Record<string, BufferGeometry> = {
    base: geo(new CylinderGeometry(1, 1, 0.06, 8)),
    box: unitBox,
    leg: unitBox,
    brace: unitBox,
    platform: geo(new CylinderGeometry(0.5, 0.5, 1, 16)),
    column: geo(new CylinderGeometry(0.85, 1, 1, 8)),
    ringOuter: geo(new TorusGeometry(1, 0.05, 6, 24)),
    ringInner: geo(new TorusGeometry(1, 0.045, 6, 20)),
    barrel: geo(new CylinderGeometry(1, 1, 1, 12)),
    lens: geo(new IcosahedronGeometry(1, 1)),
    optic: geo(new SphereGeometry(1, 24, 12)),
    rim: geo(new TorusGeometry(1, 0.06, 6, 24)),
    halo: geo(new SphereGeometry(1, 12, 9)),
    ring: geo(new TorusGeometry(1, 0.06, 6, 28)),
    sky: geo(new CylinderGeometry(1, 1, 1, 8, 1, true)),
    beam: geo(new CylinderGeometry(1, 1, 1, 6, 1, true)),
    beamCore: geo(new CylinderGeometry(1, 1, 1, 6, 1, true))
  };

  // ─── InstancedMesh registry ─────────────────────────────────────────
  const slots = new Map<string, Slot>();
  for (const variant of ["SIEGE_TOWER", "DREAD_TOWER"] as const) {
    for (const spec of PIECE_SPECS_BY_VARIANT[variant]) {
      const slotKey = `${variant}:${spec.key}`;
      const mesh = new InstancedMesh(sharedGeo[spec.geo]!, matFor(variant, spec.key), CAP * spec.mult);
      mesh.name = slotKey;
      mesh.frustumCulled = false;
      // Opaque tower/cradle/lens pieces cast AND receive a real sun shadow
      // (same convention as client-map-3d-town-overlay.ts etc. -- the shared
      // structure builder covers everything else). The additive glow lances
      // (spec.glow: halo/beam/beamCore/sky) are unlit decals like the
      // watchtower's alert ring and must not shadow-cast or receive.
      mesh.castShadow = !spec.glow;
      mesh.receiveShadow = !spec.glow;
      mesh.count = 0;
      scene.add(mesh);
      slots.set(slotKey, { mesh, count: 0, cap: CAP * spec.mult });
    }
  }

  // ─── Matrix math scaffolding ────────────────────────────────────────
  const matrix = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3();
  const qYaw = new Quaternion();
  const qLocal = new Quaternion();
  const qBeam = new Quaternion();
  const qCombined = new Quaternion();
  const qSpin = new Quaternion();
  const qIdentity = new Quaternion();
  const ringAxis = new Vector3();
  const dir = new Vector3();

  type SiegeTowerInstance = {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly wx: number;
    readonly wy: number;
    readonly variant: SiegeTowerVariant;
    readonly artilleryIndex: number;
    readonly frozen: boolean;
    readonly shape: TowerShape;
    readonly phase: number;
    readonly bases: Record<string, number>;
    yaw: number;
    fire: SiegeTowerFirePose | undefined;
  };

  const instances: SiegeTowerInstance[] = [];
  // Per-tower beam fade, keyed by world tile so it survives the camera-driven
  // clear()/addInstance() rebuilds: `scale` eases each tower's own beam length
  // in and out, and `lastBattle` keeps a finished beam aimed where it was while
  // it fades. Pruned to the current instances on commit().
  const beamStates = new Map<string, { scale: number; lastBattle?: SiegeTowerBattleTarget }>();
  const beamKeyOf = (target: SiegeTowerInstance): string => `${target.wx},${target.wy}`;
  const slotKeyOf = (variant: SiegeTowerVariant, key: string): string => `${variant}:${key}`;
  const touched = new Set<string>();

  const write = (target: SiegeTowerInstance, key: string, rel: number, ox: number, oy: number, oz: number, quat: Quaternion, sx: number, sy: number, sz: number, isAppend: boolean): void => {
    const slotKey = slotKeyOf(target.variant, key);
    const slot = slots.get(slotKey);
    if (!slot) return;
    if (isAppend) {
      if (rel === 0) target.bases[key] = slot.count;
      slot.count += 1;
    }
    position.set(target.x + ox, target.y + oy, target.z + oz);
    scale.set(sx, sy, sz).multiplyScalar(target.fire ? towerFireScale(key, target.fire) : 1);
    if (target.frozen && (key === "halo" || key === "coreHalo")) scale.setScalar(0);
    matrix.compose(position, quat, scale);
    slot.mesh.setMatrixAt(target.bases[key]! + rel, matrix);
    if (!isAppend) touched.add(slotKey);
  };

  const writeRaw = (target: SiegeTowerInstance, key: string, rel: number, matrixToWrite: Matrix4, isAppend: boolean): void => {
    const slotKey = slotKeyOf(target.variant, key);
    const slot = slots.get(slotKey);
    if (!slot) return;
    if (isAppend) {
      if (rel === 0) target.bases[key] = slot.count;
      slot.count += 1;
    }
    // Shared effect materials animate; hide combat effects on construction instances.
    if (target.frozen && ["beam", "beamCore", "sky"].includes(key)) matrixToWrite.scale(scale.setScalar(0));
    else if (target.fire) matrixToWrite.scale(scale.set(towerFireScale(key, target.fire), 1, towerFireScale(key, target.fire)));
    slot.mesh.setMatrixAt(target.bases[key]! + rel, matrixToWrite);
    if (!isAppend) touched.add(slotKey);
  };

  const flushTouched = (): void => {
    for (const slotKey of touched) {
      const slot = slots.get(slotKey);
      if (!slot || slot.count === 0) continue;
      const { mesh, count } = slot;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
    touched.clear();
  };

  const writeStatic = (target: SiegeTowerInstance, isAppend: boolean, yaw: number): void => {
    if (target.variant === "SIEGE_TOWER") { artillery.turnFrame(target.artilleryIndex, yaw); return; }
    const { shape } = target;
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    qYaw.setFromAxisAngle(Y_AXIS, yaw);
    const rx = (ox: number, oz: number): [number, number] => [ox * cosYaw + oz * sinYaw, -ox * sinYaw + oz * cosYaw];

    write(target, "base", 0, 0, 0, 0, qYaw, shape.baseR, 1, shape.baseR, isAppend);

    const corners = [rx(shape.spread, shape.spread), rx(-shape.spread, shape.spread), rx(shape.spread, -shape.spread), rx(-shape.spread, -shape.spread)];
    for (let i = 0; i < 4; i += 1) {
      write(target, "leg", i, corners[i]![0], shape.legH / 2, corners[i]![1], qYaw, shape.legW, shape.legH, shape.legW, isAppend);
    }

    let rel = 0;
    for (const levelY of [BRACE_LOW_Y, BRACE_HIGH_Y] as const) {
      write(target, "brace", rel, 0, levelY, 0, qYaw, shape.braceW, 0.05, 0.045, isAppend);
      rel += 1;
      write(target, "brace", rel, 0, levelY, 0, qYaw, 0.045, 0.05, shape.braceW, isAppend);
      rel += 1;
      for (const rot of [Math.PI / 4, -Math.PI / 4] as const) {
        qLocal.setFromAxisAngle(Y_AXIS, rot);
        qCombined.multiplyQuaternions(qYaw, qLocal);
        write(target, "brace", rel, 0, levelY, 0, qCombined, shape.braceW, 0.05, 0.045, isAppend);
        rel += 1;
      }
    }

    write(target, "platform", 0, 0, PLATFORM_Y, 0, qYaw, shape.platformW, 0.06, shape.platformW, isAppend);
    const dread = target.variant === "DREAD_TOWER";
    const height = dread ? shape.pylonTopY - PLATFORM_Y : 0.20;
    write(target, dread ? "pylon" : "column", 0, 0, PLATFORM_Y + height / 2, 0, qYaw, dread ? shape.pylonR : 0.04, height, dread ? shape.pylonR : 0.04, isAppend);
  };

  const RING_KEYS = ["ringA", "ringB", "ringC", "ringD"] as const;

  const writeLens = (target: SiegeTowerInstance, isAppend: boolean, yaw: number, pitch: number, beamLen: number, tMs: number): void => {
    const { shape } = target;
    const emitterY = shape.emitterY;

    // Beam direction: from the emitter down at `pitch` below the horizontal,
    // along azimuth `yaw`.
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    dir.set(Math.sin(yaw) * cosP, -sinP, Math.cos(yaw) * cosP);
    if (dir.lengthSq() < 0.0001) dir.set(0, -1, 0).normalize();
    dir.normalize();
    qBeam.setFromUnitVectors(Y_AXIS, dir);

    if (target.variant === "DREAD_TOWER") {
      // The core is a massive fixed reactor sphere; the beam lances out of it.
      qIdentity.set(0, 0, 0, 1);
      write(target, "core", 0, 0, emitterY, 0, qIdentity, shape.mediumR, shape.mediumR, shape.mediumR, isAppend);
      write(target, "coreHalo", 0, 0, emitterY, 0, qIdentity, shape.haloR, shape.haloR, shape.haloR, isAppend);

      // Four huge brass rings precess around the core, each tilted from the
      // vertical and swept around the shared axis at its own rate.
      const tSec = tMs / 1000;
      shape.rings.forEach((ring, i) => {
        const spin = tSec * ring.spinSpeed + target.phase + ring.phaseOffset + Math.sign(ring.spinSpeed) * (target.fire?.ringSpin ?? 0);
        const cosT = Math.cos(ring.tilt);
        const sinT = Math.sin(ring.tilt);
        ringAxis.set(Math.cos(spin) * sinT, cosT, -Math.sin(spin) * sinT).normalize();
        qSpin.setFromUnitVectors(Z_AXIS, ringAxis);
        write(target, RING_KEYS[i]!, 0, 0, emitterY, 0, qSpin, ring.radius, ring.radius, ring.radius, isAppend);
      });

      // The sky lance charges a column of light up out of the core.
      if (shape.skyH > 0) {
        position.set(target.x, target.y + emitterY + shape.skyH / 2, target.z);
        qIdentity.set(0, 0, 0, 1);
        scale.set(shape.skyThick, shape.skyH, shape.skyThick);
        matrix.compose(position, qIdentity, scale);
        writeRaw(target, "sky", 0, matrix, isAppend);
      }
    } else {
      artillery.aim(target.artilleryIndex, yaw, pitch);
      artillery.fire(target.artilleryIndex, target.fire && towerFireArtilleryPose(target.fire));
    }

    // Beam: a unit cylinder stretched from the emitter down to the impact point.
    const beamMidX = target.x + dir.x * (beamLen / 2);
    const beamMidY = target.y + emitterY + dir.y * (beamLen / 2);
    const beamMidZ = target.z + dir.z * (beamLen / 2);
    position.set(beamMidX, beamMidY, beamMidZ);
    scale.set(shape.beamR, beamLen, shape.beamR);
    matrix.compose(position, qBeam, scale);
    writeRaw(target, "beam", 0, matrix, isAppend);
    scale.set(shape.beamR * 0.45, beamLen, shape.beamR * 0.45);
    matrix.compose(position, qBeam, scale);
    writeRaw(target, "beamCore", 0, matrix, isAppend);
  };

  // ─── Public API ─────────────────────────────────────────────────────
  const clear = (): void => {
    housing.clear();
    artillery.clear();
    for (const slot of slots.values()) slot.count = 0;
    instances.length = 0;
  };

  const addInstance = (sceneX: number, sceneZ: number, surfaceY: number, worldTileX: number, worldTileY: number, variant: SiegeTowerVariant, frozen = false): void => {
    if (instances.length >= CAP) return;
    if (variant === "DREAD_TOWER") housing.add({ kind: "DREAD_HOUSING", x: sceneX, y: surfaceY, z: sceneZ, foundation: false, operational: !frozen });
    const artilleryIndex = variant === "SIEGE_TOWER" ? artillery.add(sceneX, surfaceY, sceneZ, 0, frozen) : -1;
    const hash = ((worldTileX * 92_821) ^ (worldTileY * 68_917)) >>> 0;
    const phase = ((hash % 1000) / 1000) * Math.PI * 2;
    const target: SiegeTowerInstance = { x: sceneX, y: surfaceY, z: sceneZ, wx: worldTileX, wy: worldTileY, variant, artilleryIndex, frozen, shape: SHAPES[variant], phase, bases: {}, yaw: 0, fire: undefined };
    writeStatic(target, true, 0);
    writeLens(target, true, 0, variant === "SIEGE_TOWER" ? ARTILLERY_PARK_PITCH.tower : Math.PI / 2, 0, 0);
    instances.push(target);
  };

  const commit = (): void => {
    housing.commit();
    artillery.commit();
    const liveKeys = new Set(instances.map(beamKeyOf));
    for (const key of beamStates.keys()) if (!liveKeys.has(key)) beamStates.delete(key);
    for (const slot of slots.values()) {
      const { mesh, count } = slot;
      mesh.count = count;
      if (count === 0) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  let beamOp = 0;
  const beamed: SiegeTowerBattleTarget[] = [];
  const update: SiegeTowerOverlay["update"] = (nowMs, battleTargetFor, fire) => {
    beamed.length = 0;
    if (instances.length === 0) return beamed;
    const structureMode = rotationMode() === "structure";
    const battles = instances.map((target) => (target.frozen ? undefined : battleTargetFor?.(target.wx, target.wy)));
    for (const battle of battles) if (battle) beamed.push(battle);
    const hasBattle = beamed.length > 0;

    beamOp = approach(beamOp, hasBattle ? 1 : 0, 0.05);
    const flicker = 0.78 + 0.22 * Math.sin(nowMs * 0.02);
    const haloGlow = 0.12 + 0.20 * beamOp + 0.04 * Math.sin(nowMs * 0.004);
    const siegeMats = matsOf.SIEGE_TOWER;
    siegeMats.beam.opacity = beamOp * flicker;
    siegeMats.beamCore.opacity = beamOp * 0.95 * flicker;
    siegeMats.halo.opacity = haloGlow;
    const dreadMats = matsOf.DREAD_TOWER;
    dreadMats.beam.opacity = beamOp * (0.85 + 0.1 * Math.sin(nowMs * 0.013)) * flicker;
    dreadMats.beamCore.opacity = beamOp * 0.9 * flicker;
    dreadMats.halo.opacity = haloGlow;
    dreadMats.sky.opacity = 0.08 + 0.1 * beamOp + 0.05 * Math.sin(nowMs * 0.003);

    instances.forEach((target, i) => {
      if (target.frozen) return;
      const battle = battles[i];
      const beam = beamStates.get(beamKeyOf(target)) ?? { scale: 0 };
      beamStates.set(beamKeyOf(target), beam);
      if (battle) beam.lastBattle = battle;
      beam.scale = approach(beam.scale, battle ? 1 : 0, 0.05);
      const elapsed = siegeFireElapsedSec(fire, target.wx, target.wy, nowMs);
      target.fire = elapsed === undefined ? undefined : siegeTowerFirePose(target.variant, elapsed);
      const aimBattle = battle ?? (beam.scale > 0 ? beam.lastBattle : undefined);
      const aim = siegeTowerAim(target.wx, target.wy, target.shape.emitterY, target.yaw, aimBattle);
      const pitch = target.variant === "SIEGE_TOWER" && !aimBattle ? ARTILLERY_PARK_PITCH.tower : aim.pitch;
      target.yaw = turnToward(target.yaw, aim.yaw, 0.08);
      if (structureMode) writeStatic(target, false, target.yaw);
      writeLens(target, false, target.yaw, pitch, aim.beamLen * beam.scale, nowMs);
    });
    artillery.commit();
    flushTouched();
    return beamed;
  };

  const dispose = (): void => {
    housing.dispose();
    artillery.dispose();
    for (const slot of slots.values()) {
      scene.remove(slot.mesh);
      slot.mesh.dispose();
    }
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  const hasInstances = (): boolean => instances.length > 0;

  return { clear, addInstance, commit, update, hasInstances, dispose };
};