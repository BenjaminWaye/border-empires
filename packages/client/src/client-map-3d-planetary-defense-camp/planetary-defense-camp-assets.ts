// Loads the two Planetary Defense camp models baked by
// packages/client/scripts/bake-planetary-defense-camp-models.py:
//
//   CAMP    a camp on open land -- pillbox, barricade and checkpoint, already
//           laid out in tile units (one tile is 1 x 1, ground at y = 0,
//           +z towards the camera), so it is placed at scale 1.
//   BANNER  a camp in a captured town or dock -- only the war banner,
//           normalised to height 1 so the overlay sizes it over the town.
//
// Unlike the vertex-coloured farmland and fishing models, these keep Meshy's
// painted texture (512 px JPEG in the .glb): the owner chose the weathered,
// gritty look as a contrast with the Houses' clean brass towns. Each source
// mesh becomes one part (its world transform baked into the geometry, its
// textured material kept) for one InstancedMesh.
import { MeshStandardMaterial } from "three";
import type { BufferGeometry, Material, Mesh, Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export const PLANETARY_DEFENSE_CAMP_MODEL_URL = "/models/planetary-defense-camp.glb";
export const PLANETARY_DEFENSE_BANNER_MODEL_URL = "/models/planetary-defense-banner.glb";

export type CampModelPart = { readonly geometry: BufferGeometry; readonly material: Material };

/** Every mesh under `root` as a part: geometry in the root's frame, material
 * as authored (a standard material keeps its texture; anything else falls
 * back to a plain matte grey so a broken export still renders). */
export const campModelParts = (root: Object3D): CampModelPart[] => {
  root.updateMatrixWorld(true);
  const parts: CampModelPart[] = [];
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    const source = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const material = source instanceof MeshStandardMaterial ? source.clone() : new MeshStandardMaterial({ color: "#6b6b66", roughness: 0.9 });
    parts.push({ geometry, material });
  });
  return parts;
};

const cache = new Map<string, Promise<CampModelPart[]>>();

/** Loads (once per page) and splits a camp model into instanceable parts.
 * Callers must not dispose the shared parts' geometry or textures. */
export const loadCampModelParts = (url: string): Promise<CampModelPart[]> => {
  let cached = cache.get(url);
  if (!cached) {
    cached = new GLTFLoader().loadAsync(url).then((gltf) => {
      const parts = campModelParts(gltf.scene);
      if (parts.length === 0) throw new Error(`${url} contains no mesh`);
      return parts;
    });
    cache.set(url, cached);
  }
  return cached;
};
