import {
  Color,
  ConeGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  RGBADepthPacking,
  RingGeometry,
  Scene,
  type Texture
} from "three";

import { applyBuildingEnvMap } from "./client-map-3d-building-envmap/client-map-3d-building-envmap.js";
import type { MusterFlagDesign } from "./client-cosmetics/client-cosmetics.js";
import type { CrestCosmeticId } from "@border-empires/shared";
import { bannerCrestIndex } from "./client-map-3d-muster-banner/muster-banner-crest-atlas.js";
import { BANNER_DESIGN_INDEX, createMusterBannerClothMaterials } from "./client-map-3d-muster-banner/muster-banner-cloth-material.js";
import { getMusterBannerGeometry, MUSTER_PLINTH_LEDGES, MUSTER_PLINTH_OUTER_RADIUS } from "./client-map-3d-muster-banner/muster-banner-geometry.js";
import { createMusterBannerRegalia, type RegaliaFlag } from "./client-map-3d-muster-banner/muster-banner-regalia.js";
import { applyMarbleFinish } from "./client-map-3d-muster-banner/muster-banner-marble-material.js";
import { createMusterVoidLegionLayer, type VoidLegionFlag } from "./client-map-3d-muster-banner/muster-banner-void-legion.js";
import { createMusterProgressBadgeLayer, type MusterProgressBadgeSlot } from "./client-map-3d-muster-progress-badge.js";
import type { MusterBadgeInfo } from "./client-muster-flag-badge/client-muster-flag-badge.js";
import { TOWN_BASE_LIFT } from "./client-map-3d-town-overlay.js";

// Muster overlay: every mustering tile carries a war banner in its owner's
// colour, a board-game piece standing on an octagonal marble-and-brass
// plate as the towns (client-map-3d-muster-banner/). The cloth flies in the
// wind entirely in its shader; soldier dots still march in from the tile's
// edges to the plinth, showing troops assembling. The waypoint queue uses a
// small pennant instead (client-map-3d-waypoint-flag/), with no soldiers.
//
// Design:
//   • Up to MAX banners on screen at once — mustering on several border
//     tiles simultaneously is an explicit play pattern, so each part (matte
//     stone, metalwork, owner-coloured enamel, cloth) is one InstancedMesh
//     shared across all mustering tiles, all four sharing one transform
//     buffer. The banners never move, so transforms upload on commit only.
//   • Lit, depth-tested and shadow-casting like the towns, so the pieces sit
//     in the world rather than float over it.
//   • ADVANCE mode: the colour is lifted toward white and the banner whips
//     faster in the wind; soldier dots march faster.
//   • Dot count scales with fill ratio (sparse at start, dense near full).
//   • Under siege (an enemy attack targets the flag's own tile, so its troops
//     are pinned -- client-muster-siege.ts): a red ring pulses round the
//     plinth and the soldiers stop marching in and stand guard at its rim.
//     Driven by siegeEndsAt in tick(), so it switches off on its own when the
//     fight resolves, without waiting for a terrain rebuild.
//   • Our own flags carry a percentage badge above the banner -- how far the
//     flag is toward the attack it's gathering for, or how full it is
//     (client-muster-flag-badge.ts, client-map-3d-muster-progress-badge.ts).
//     Its source is read every tick, so the number climbs between terrain
//     rebuilds too.

const MAX = 256;
const ADVANCE_WIND_SPEED = 1.6;

export const SOLDIER_W = 0.022;
const SOLDIER_H = 0.048;
// Stand on a town tile's base plate (TOWN_BASE_LIFT) rather than sunk into it:
// soldiers are depth-tested.
const SOLDIER_Y = SOLDIER_H * 0.5 + TOWN_BASE_LIFT + 0.002;
const SOLDIERS_MAX = 16;
const SOLDIERS_MIN = 3;
const MARCH_HOLD_MS = 3400;
const MARCH_ADVANCE_MS = 2000;
/** Soldiers halt at the plinth's rim rather than marching into it. */
const MARCH_REACH = 0.4;
/** Soldiers are depth-tested, so one standing inside the plinth (corner caps
 *  included) would be buried in it: their centres keep this far out. */
const SOLDIER_RIM_RADIUS = MUSTER_PLINTH_OUTER_RADIUS + SOLDIER_W * 0.5 + 0.002;
const SIEGE_GUARD_RADIUS = SOLDIER_RIM_RADIUS;
const SIEGE_RING_INNER = 0.38;
const SIEGE_RING_OUTER = 0.47;
const SIEGE_RING_LIFT = 0.012;
const SIEGE_PULSE_MS = 900;

// Murmur3-style hash [0,1) — same mixing as the settle overlay wanderHash.
const hash01 = (wx: number, wy: number, i: number, salt: number): number => {
  let h = Math.imul(wx | 0, 374761393);
  h = Math.imul(h + ((wy | 0) ^ 0x5bd1e995), -1640531535);
  h = Math.imul(h + (i | 0), -549389765);
  h = Math.imul(h + (salt | 0), 1597334677);
  h = Math.imul(h ^ (h >>> 16), -2048144789);
  h = Math.imul(h ^ (h >>> 13), -1028477387);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

// Returns tile-local {x, z} for a soldier marching from the tile edge toward the plinth.
export const soldierPos = (
  nowMs: number, wx: number, wy: number, i: number, periodMs: number
): { x: number; z: number } => {
  const offset = hash01(wx, wy, i, 7) * periodMs;
  const t = ((nowMs + offset) % periodMs) / periodMs; // 0=edge, 1=plinth

  const edge = Math.floor(hash01(wx, wy, i, 31) * 4);
  const along = (hash01(wx, wy, i, 53) - 0.5) * 0.9;
  let sx = 0, sz = 0;
  if      (edge === 0) { sx = -0.46; sz = along; }
  else if (edge === 1) { sx =  0.46; sz = along; }
  else if (edge === 2) { sx = along; sz = -0.46; }
  else                 { sx = along; sz =  0.46; }

  const scale = 1 - t * MARCH_REACH;
  const x = sx * scale, z = sz * scale;
  const r = Math.hypot(x, z);
  if (r >= SOLDIER_RIM_RADIUS) return { x, z };
  if (r === 0) return { x: SOLDIER_RIM_RADIUS, z: 0 };
  return { x: (x / r) * SOLDIER_RIM_RADIUS, z: (z / r) * SOLDIER_RIM_RADIUS };
};

// Besieged: soldiers stop marching in and stand evenly round the plinth rim,
// guarding the flag.
const siegeGuardPos = (i: number, count: number): { x: number; z: number } => {
  const angle = (i / Math.max(1, count)) * Math.PI * 2;
  return { x: Math.cos(angle) * SIEGE_GUARD_RADIUS, z: Math.sin(angle) * SIEGE_GUARD_RADIUS };
};

type TileEntry = {
  sceneX: number; sceneZ: number; surfaceY: number;
  fillRatio: number; advance: boolean;
  worldTileX: number; worldTileY: number;
  tintColor: Color;
  /** The owner's muster flag cosmetic: embroidery only (muster-banner-cloth-material.ts). */
  design: MusterFlagDesign;
  /** The owner's House crest, stitched in place of the device; undefined keeps the device. */
  crest: CrestCosmeticId | undefined;
  /** Epoch ms the siege on this flag's tile resolves; 0 when not besieged. */
  siegeEndsAt: number;
};

export type MusterOverlay = {
  readonly clear: () => void;
  readonly addMuster: (
    sceneX: number, sceneZ: number, surfaceY: number,
    fillRatio: number, ownerColor: string, advance: boolean,
    worldTileX: number, worldTileY: number, siegeEndsAt?: number, design?: MusterFlagDesign, crest?: CrestCosmeticId
  ) => void;
  readonly commit: () => void;
  readonly tick:    (nowMs: number) => void;
  readonly dispose: () => void;
};

/**
 * `badgeLookup` is called once per tick and returns a per-flag lookup (tile
 * key `${x},${y}` -> badge, undefined for rival flags) -- see
 * client-muster-flag-badge.ts's musterBadgeLookup. Omitted, no badges are drawn.
 */
export const createMusterOverlay = (
  scene: Scene,
  envMap?: Texture,
  badgeLookup?: () => (tileKey: string) => MusterBadgeInfo | undefined
): MusterOverlay => {
  const geometry = getMusterBannerGeometry();
  // The towns' AFC-style metalwork (client-map-3d-town-overlay.ts); the
  // plinth is polished marble under a light clearcoat, so it doesn't read as
  // plastic up close.
  const bodyMaterial = new MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.22, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.08, flatShading: true
  });
  applyMarbleFinish(bodyMaterial, MUSTER_PLINTH_LEDGES);
  const metalMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.7, flatShading: true });
  // Lacquered enamel in the owner's colour, from instanceColor: a clearcoat
  // over the paint, like a premium miniature's varnish.
  const enamelMaterial = new MeshPhysicalMaterial({
    color: "#ffffff", roughness: 0.4, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.12, flatShading: true
  });
  for (const material of [bodyMaterial, metalMaterial, enamelMaterial]) applyBuildingEnvMap(material, envMap);
  const clothMaterials = createMusterBannerClothMaterials();
  applyBuildingEnvMap(clothMaterials.cloth, envMap);
  const depthMaterial = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });

  // Each overlay gets its own copy of the cloth so its per-instance wind
  // attribute never clashes with another overlay's.
  const clothGeometry = geometry.cloth.clone();
  const wind = new InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
  clothGeometry.setAttribute("aBannerWind", wind);
  const design = new InstancedBufferAttribute(new Float32Array(MAX), 1);
  clothGeometry.setAttribute("aBannerDesign", design);
  const crestAttr = new InstancedBufferAttribute(new Float32Array(MAX), 1);
  clothGeometry.setAttribute("aBannerCrest", crestAttr);

  const body = new InstancedMesh(geometry.body, bodyMaterial, MAX);
  const metal = new InstancedMesh(geometry.metal, metalMaterial, MAX);
  const enamel = new InstancedMesh(geometry.tinted, enamelMaterial, MAX);
  const cloth = new InstancedMesh(clothGeometry, clothMaterials.cloth, MAX);
  body.customDepthMaterial = depthMaterial;
  metal.customDepthMaterial = depthMaterial;
  enamel.customDepthMaterial = depthMaterial;
  cloth.customDepthMaterial = clothMaterials.depth;
  const pieceMeshes = [body, metal, enamel, cloth];
  for (const [i, mesh] of pieceMeshes.entries()) {
    mesh.name = `muster-banner-${["body", "metal", "enamel", "cloth"][i]}`;
    // One transform buffer, uploaded once for all four parts.
    if (mesh !== body) mesh.instanceMatrix = body.instanceMatrix;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = 0;
  }

  // Gilded extras of flags whose owner shows the High-noble standard cosmetic.
  const regalia = createMusterBannerRegalia(scene, MAX, envMap, depthMaterial);
  const regaliaFlags: RegaliaFlag[] = [];
  // The Void Legion standard's black plinth, gunmetal and light rings, drawn in place of the default plinth and metal.
  const voidLegion = createMusterVoidLegionLayer(scene, MAX, envMap, depthMaterial);
  const voidLegionFlags: VoidLegionFlag[] = [];

  const soldierGeom = new ConeGeometry(SOLDIER_W * 0.5, SOLDIER_H, 4); // tiny soldier silhouette
  const soldierMat  = new MeshBasicMaterial({ toneMapped: false, color: "#0a0d18", depthWrite: false, transparent: true });
  const soldierMesh = new InstancedMesh(soldierGeom, soldierMat, MAX * SOLDIERS_MAX);
  soldierMesh.frustumCulled = false;
  soldierMesh.count = 0;
  soldierMesh.name = "muster-soldiers";
  soldierMesh.renderOrder = 36;

  const siegeRingGeom = new RingGeometry(SIEGE_RING_INNER, SIEGE_RING_OUTER, 32);
  siegeRingGeom.rotateX(-Math.PI / 2);
  const siegeRingMat = new MeshBasicMaterial({ toneMapped: false, color: "#ff3b30", transparent: true, depthWrite: false, opacity: 0.6 });
  const siegeRingMesh = new InstancedMesh(siegeRingGeom, siegeRingMat, MAX);
  siegeRingMesh.name = "muster-siege-ring";
  siegeRingMesh.frustumCulled = false;
  siegeRingMesh.count = 0;
  siegeRingMesh.renderOrder = 35;

  scene.add(...pieceMeshes, soldierMesh, siegeRingMesh);
  const progressBadges = createMusterProgressBadgeLayer(scene);
  const badgeSlots: MusterProgressBadgeSlot[] = [];

  const entries: TileEntry[] = [];
  const tmpColor = new Color();
  const white = new Color("#ffffff");
  const matrix = new Matrix4();
  const dummy = new Object3D();

  const clear = (): void => { entries.length = 0; };

  const addMuster = (
    sceneX: number, sceneZ: number, surfaceY: number,
    fillRatio: number, ownerColor: string, advance: boolean,
    worldTileX: number, worldTileY: number, siegeEndsAt = 0, design: MusterFlagDesign = "default", crest?: CrestCosmeticId
  ): void => {
    if (entries.length >= MAX) return;
    tmpColor.set(ownerColor);
    if (advance) tmpColor.lerp(white, 0.30); // brighter in ADVANCE
    entries.push({ sceneX, sceneZ, surfaceY, fillRatio, advance, worldTileX, worldTileY, tintColor: tmpColor.clone(), siegeEndsAt, design, crest });
  };

  const commit = (): void => {
    const count = entries.length;
    // Void Legion flags last: the default plinth and metal then draw only the instances before them.
    entries.sort((a, b) => Number(a.design === "flag-void-legion") - Number(b.design === "flag-void-legion"));
    for (const mesh of pieceMeshes) mesh.count = count;
    regaliaFlags.length = 0;
    voidLegionFlags.length = 0;
    for (let i = 0; i < count; i++) {
      const e = entries[i]!;
      body.setMatrixAt(i, matrix.makeTranslation(e.sceneX, e.surfaceY + TOWN_BASE_LIFT, e.sceneZ));
      if (e.design === "flag-void-legion") voidLegionFlags.push({ x: e.sceneX, y: e.surfaceY + TOWN_BASE_LIFT, z: e.sceneZ });
      if (e.design === "flag-high-noble") {
        regaliaFlags.push({ x: e.sceneX, y: e.surfaceY + TOWN_BASE_LIFT, z: e.sceneZ, tint: e.tintColor, seed: hash01(e.worldTileX, e.worldTileY, 0, 41) });
      }
      enamel.setColorAt(i, e.tintColor);
      cloth.setColorAt(i, e.tintColor);
      wind.setXY(i, hash01(e.worldTileX, e.worldTileY, 0, 99), e.advance ? ADVANCE_WIND_SPEED : 1);
      design.setX(i, BANNER_DESIGN_INDEX[e.design]);
      crestAttr.setX(i, bannerCrestIndex(e.crest));
    }
    body.instanceMatrix.clearUpdateRanges();
    wind.clearUpdateRanges();
    design.clearUpdateRanges();
    crestAttr.clearUpdateRanges();
    regalia.commit(regaliaFlags);
    voidLegion.commit(voidLegionFlags);
    body.count = count - voidLegionFlags.length;
    metal.count = body.count;
    if (count === 0) return;
    body.instanceMatrix.addUpdateRange(0, count * 16);
    body.instanceMatrix.needsUpdate = true;
    wind.addUpdateRange(0, count * 2);
    wind.needsUpdate = true;
    design.addUpdateRange(0, count);
    design.needsUpdate = true;
    crestAttr.addUpdateRange(0, count);
    crestAttr.needsUpdate = true;
    for (const mesh of [enamel, cloth]) {
      const colors = mesh.instanceColor;
      if (!colors) continue;
      colors.clearUpdateRanges();
      colors.addUpdateRange(0, count * 3);
      colors.needsUpdate = true;
    }
  };

  const applySoldierMatrices = (nowMs: number): void => {
    if (entries.length === 0) { soldierMesh.count = 0; return; }
    let writeIdx = 0;
    const epochMs = Date.now();
    for (const e of entries) {
      const period = e.advance ? MARCH_ADVANCE_MS : MARCH_HOLD_MS;
      const besieged = e.siegeEndsAt > epochMs;
      const activeSoldiers = Math.max(
        SOLDIERS_MIN,
        Math.round(SOLDIERS_MIN + e.fillRatio * (SOLDIERS_MAX - SOLDIERS_MIN))
      );
      for (let i = 0; i < activeSoldiers; i++) {
        const { x, z } = besieged
          ? siegeGuardPos(i, activeSoldiers)
          : soldierPos(nowMs, e.worldTileX, e.worldTileY, i, period);
        dummy.position.set(e.sceneX + x, e.surfaceY + SOLDIER_Y, e.sceneZ + z);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        soldierMesh.setMatrixAt(writeIdx++, dummy.matrix);
      }
    }
    soldierMesh.count = writeIdx;
    soldierMesh.instanceMatrix.clearUpdateRanges();
    soldierMesh.instanceMatrix.addUpdateRange(0, soldierMesh.count * 16);
    soldierMesh.instanceMatrix.needsUpdate = true;
  };

  const applySiegeRings = (nowMs: number): void => {
    const epochMs = Date.now();
    let writeIdx = 0;
    for (const e of entries) {
      if (e.siegeEndsAt <= epochMs) continue;
      siegeRingMesh.setMatrixAt(writeIdx++, matrix.makeTranslation(e.sceneX, e.surfaceY + SIEGE_RING_LIFT, e.sceneZ));
    }
    siegeRingMesh.count = writeIdx;
    if (writeIdx === 0) return;
    siegeRingMat.opacity = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin((nowMs / SIEGE_PULSE_MS) * Math.PI * 2));
    siegeRingMesh.instanceMatrix.clearUpdateRanges();
    siegeRingMesh.instanceMatrix.addUpdateRange(0, writeIdx * 16);
    siegeRingMesh.instanceMatrix.needsUpdate = true;
  };

  const applyProgressBadges = (nowMs: number): void => {
    badgeSlots.length = 0;
    const lookup = entries.length > 0 ? badgeLookup?.() : undefined;
    if (lookup) {
      for (const e of entries) {
        const badge = lookup(`${e.worldTileX},${e.worldTileY}`);
        if (!badge) continue;
        badgeSlots.push({
          wx: e.worldTileX, wy: e.worldTileY, sceneX: e.sceneX, sceneZ: e.sceneZ, surfaceY: e.surfaceY + TOWN_BASE_LIFT,
          ratio: badge.ratio, kind: badge.kind, text: badge.text, phase: hash01(e.worldTileX, e.worldTileY, 0, 41)
        });
      }
    }
    progressBadges.sync(badgeSlots, nowMs);
  };

  const tick = (nowMs: number): void => {
    clothMaterials.tick(nowMs);
    regalia.tick(nowMs);
    applySoldierMatrices(nowMs);
    applySiegeRings(nowMs);
    applyProgressBadges(nowMs);
  };

  const dispose = (): void => {
    scene.remove(...pieceMeshes, soldierMesh, siegeRingMesh);
    regalia.dispose();
    voidLegion.dispose();
    // The baked plinth geometry is shared across overlays; only the cloth copy is ours.
    clothGeometry.dispose();
    for (const material of [bodyMaterial, metalMaterial, enamelMaterial, depthMaterial]) material.dispose();
    clothMaterials.dispose();
    for (const mesh of pieceMeshes) mesh.dispose();
    soldierGeom.dispose();
    soldierMat.dispose();
    siegeRingGeom.dispose();
    siegeRingMat.dispose();
    siegeRingMesh.dispose();
    progressBadges.dispose();
  };

  return { clear, addMuster, commit, tick, dispose };
};
