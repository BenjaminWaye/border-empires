// The fort overlay's skinned meshes (client-map-3d-fort-overlay.ts): one
// FortSkinTierMeshes per (skin, tier) actually on screen, made on first use
// and kept for the overlay's life -- the domain is fixed (skins x four tiers),
// so this never grows with play. The overlay fills each with the same
// addFortPieces it uses for the default look, through its own counters.
import type { BufferGeometry, Scene, Texture } from "three";
import { buildFortSkinGeometry, disposeFortSkinGeometry, type FortDimensions, type FortSkinGeometry } from "./fort-skin-geometry.js";
import { createFortSkinTierMeshes, type FortSkinTierMeshes, type FortTier } from "./fort-skin-meshes.js";
import type { SkinnedBuildingSkin } from "./town-skin-geometry.js";

export type FortSkinEntry<Counters> = { readonly meshes: FortSkinTierMeshes; readonly counters: Counters };

export type FortSkinLayer<Counters> = {
  readonly entryFor: (skin: SkinnedBuildingSkin, tier: FortTier) => FortSkinEntry<Counters>;
  readonly entries: () => Iterable<FortSkinEntry<Counters>>;
  /** Counts the halos with their sources and hides every mesh with nothing to draw. */
  readonly syncVisibility: () => void;
  readonly dispose: () => void;
};

export const createFortSkinLayer = <Counters>(
  scene: Scene,
  dimensions: FortDimensions,
  blockGeometry: BufferGeometry,
  capacity: { readonly tiles: number; readonly blocks: number },
  envMap: Texture | undefined,
  emptyCounters: () => Counters
): FortSkinLayer<Counters> => {
  const made = new Map<string, FortSkinEntry<Counters>>();
  let geometry: FortSkinGeometry | undefined;
  const solids = (meshes: FortSkinTierMeshes) => [meshes.wallN, meshes.wallS, meshes.wallE, meshes.wallW, meshes.towers, meshes.blocks];
  return {
    entryFor: (skin, tier) => {
      const key = `${skin}:${tier}`;
      let entry = made.get(key);
      if (!entry) {
        geometry ??= buildFortSkinGeometry(dimensions);
        const meshes = createFortSkinTierMeshes(skin, tier, geometry, blockGeometry, capacity, envMap);
        scene.add(...solids(meshes), ...meshes.followers.map((follower) => follower.mesh));
        entry = { meshes, counters: emptyCounters() };
        made.set(key, entry);
      }
      return entry;
    },
    entries: () => made.values(),
    syncVisibility: () => {
      for (const { meshes } of made.values()) {
        for (const mesh of solids(meshes)) mesh.visible = mesh.count > 0;
        for (const { mesh, source } of meshes.followers) {
          mesh.count = source.count;
          mesh.visible = source.count > 0;
        }
      }
    },
    dispose: () => {
      for (const { meshes } of made.values()) {
        scene.remove(...solids(meshes), ...meshes.followers.map((follower) => follower.mesh));
        for (const material of meshes.materials) material.dispose();
      }
      made.clear();
      if (geometry) disposeFortSkinGeometry(geometry);
      geometry = undefined;
    }
  };
};
