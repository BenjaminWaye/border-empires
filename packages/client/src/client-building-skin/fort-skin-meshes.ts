// Instanced meshes for forts drawn in a building skin (client-map-3d-fort-
// overlay.ts). One set per fort tier, made the first time a fort of that
// tier and skin is on screen, so a skin no one in view shows costs nothing.
//
// Each tier keeps its own look inside the skin, so the fort ladder still
// reads at a glance (a rival must still see how strong a fort is: money never
// buys power): the Palisade is warm bronze carbon with a dim light, the stone
// Fort charcoal, the Titanium Bastion pale brushed gunmetal, and the Thunder
// Bastion the blackest, with the brightest, near-white light. Each tier's plate
// differs from every other in brightness (fort-skin-tiers.test.ts).
import { InstancedMesh, MeshStandardMaterial, type BufferGeometry, type Material, type Texture } from "three";
import type { FortificationOverlayKind } from "../client-fortification-overlays/client-fortification-overlays.js";
import { applyBuildingEnvMap } from "../client-map-3d-building-envmap/client-map-3d-building-envmap.js";
import { VOID_LEGION_CORE, VOID_LEGION_CYAN } from "./building-skin.js";
import type { FortSkinGeometry } from "./fort-skin-geometry.js";
import { createSkinBodyMaterial, createSkinHaloMaterial, type SkinBodyFinish } from "./skin-glow-material.js";
import type { SkinnedBuildingSkin } from "./town-skin-geometry.js";

export type FortTier = Extract<FortificationOverlayKind, "FORT" | "PALISADE" | "TITANIUM_BASTION" | "THUNDER_BASTION">;

type Rgb = readonly [number, number, number];
type TierLook = { readonly wall: SkinBodyFinish; readonly tower: SkinBodyFinish; readonly light: Rgb; readonly strength: number; readonly halo: number };

const VOID_LEGION_TIERS: Readonly<Record<FortTier, TierLook>> = {
  PALISADE: {
    wall: { color: "#5a4632", roughness: 0.7, metalness: 0.3 },
    tower: { color: "#6a543d", roughness: 0.66, metalness: 0.35 },
    light: VOID_LEGION_CYAN, strength: 1.1, halo: 0.35
  },
  FORT: {
    wall: { color: "#2c3138", roughness: 0.38, metalness: 0.8 },
    tower: { color: "#363c45", roughness: 0.28, metalness: 0.88 },
    light: VOID_LEGION_CYAN, strength: 1.8, halo: 0.6
  },
  TITANIUM_BASTION: {
    wall: { color: "#7a8794", roughness: 0.3, metalness: 0.9 },
    tower: { color: "#8c99a6", roughness: 0.24, metalness: 0.92 },
    light: VOID_LEGION_CYAN, strength: 2.0, halo: 0.6
  },
  THUNDER_BASTION: {
    wall: { color: "#0b0c10", roughness: 0.26, metalness: 0.9 },
    tower: { color: "#12141a", roughness: 0.2, metalness: 0.94 },
    light: VOID_LEGION_CORE, strength: 2.6, halo: 0.8
  }
};

const TIER_LOOKS: Readonly<Record<SkinnedBuildingSkin, Readonly<Record<FortTier, TierLook>>>> = { "void-legion": VOID_LEGION_TIERS };

/** The wall finish a skinned fort tier is drawn with. */
export const fortSkinWallColor = (skin: SkinnedBuildingSkin, tier: FortTier): string => TIER_LOOKS[skin][tier].wall.color;

/** Same shape as the default fort's per-tier meshes, plus the halo meshes that follow them. */
export type FortSkinTierMeshes = {
  readonly wallN: InstancedMesh;
  readonly wallS: InstancedMesh;
  readonly wallE: InstancedMesh;
  readonly wallW: InstancedMesh;
  readonly towers: InstancedMesh;
  readonly blocks: InstancedMesh;
  /** Halos, each drawing with its source's instance matrices and count. */
  readonly followers: ReadonlyArray<{ readonly mesh: InstancedMesh; readonly source: InstancedMesh }>;
  readonly materials: readonly Material[];
};

export const createFortSkinTierMeshes = (
  skin: SkinnedBuildingSkin,
  tier: FortTier,
  geometry: FortSkinGeometry,
  blockGeometry: BufferGeometry,
  capacity: { readonly tiles: number; readonly blocks: number },
  envMap: Texture | undefined
): FortSkinTierMeshes => {
  const look = TIER_LOOKS[skin][tier];
  const wallMaterial = createSkinBodyMaterial(look.wall, look.light, look.strength);
  const towerMaterial = createSkinBodyMaterial(look.tower, look.light, look.strength);
  // Loose breach stone: the plain armour, no light.
  const blockMaterial = new MeshStandardMaterial({ color: look.wall.color, roughness: look.wall.roughness, metalness: look.wall.metalness, flatShading: true });
  for (const material of [wallMaterial, towerMaterial, blockMaterial]) applyBuildingEnvMap(material, envMap);
  const haloMaterial = createSkinHaloMaterial(look.light, look.halo);
  const solid = (part: BufferGeometry, material: Material, count: number): InstancedMesh => {
    const mesh = new InstancedMesh(part, material, count);
    mesh.name = `fort-${skin}-${tier}`;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = 0;
    mesh.visible = false;
    return mesh;
  };
  const wallN = solid(geometry.wallAlongX, wallMaterial, capacity.tiles);
  const wallS = solid(geometry.wallAlongX, wallMaterial, capacity.tiles);
  const wallE = solid(geometry.wallAlongZ, wallMaterial, capacity.tiles);
  const wallW = solid(geometry.wallAlongZ, wallMaterial, capacity.tiles);
  const towers = solid(geometry.tower, towerMaterial, capacity.tiles * 4);
  const blocks = solid(blockGeometry, blockMaterial, capacity.blocks);
  const halo = (part: BufferGeometry, source: InstancedMesh) => {
    const mesh = new InstancedMesh(part, haloMaterial, source.instanceMatrix.count);
    mesh.name = `fort-${skin}-${tier}-halo`;
    mesh.instanceMatrix = source.instanceMatrix;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    return { mesh, source };
  };
  const followers = [
    halo(geometry.wallHaloAlongX, wallN),
    halo(geometry.wallHaloAlongX, wallS),
    halo(geometry.wallHaloAlongZ, wallE),
    halo(geometry.wallHaloAlongZ, wallW),
    halo(geometry.towerHalo, towers)
  ];
  return { wallN, wallS, wallE, wallW, towers, blocks, followers, materials: [wallMaterial, towerMaterial, blockMaterial, haloMaterial] };
};
