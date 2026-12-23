import { Color, InstancedMesh, Matrix4, MeshStandardMaterial, type Scene } from "three";
import { bannerCrestIndex } from "../client-map-3d-muster-banner/muster-banner-crest-atlas.js";
import { postFlagGeometry } from "./post-flag-3d.js";
import { postModel } from "./post-model.js";
import type { PostFlag } from "./post-flag.js";
import type { Post } from "./post.js";

export function createPostBatch(scene: Scene, capacity: number) {
  const detailed = postModel();
  const simplified = postModel(true);
  const mesh = new InstancedMesh(detailed, new MeshStandardMaterial({ vertexColors: true, flatShading: true }), capacity);
  const flag = postFlagGeometry(capacity);
  const cloth = new InstancedMesh(flag.geometry, flag.material, capacity);
  const color = new Color();
  cloth.setColorAt(0, color);
  cloth.instanceMatrix = mesh.instanceMatrix;
  const layers = [mesh, cloth];
  for (const layer of layers) {
    layer.count = 0;
    layer.frustumCulled = false;
    layer.castShadow = true;
    layer.receiveShadow = true;
    scene.add(layer);
  }
  const matrix = new Matrix4();
  return {
    add(x: number, z: number, y: number, post: Post, appearance?: PostFlag) {
      if (mesh.count >= capacity) return;
      const i = mesh.count++;
      mesh.setMatrixAt(i, matrix.makeTranslation(x + post.localX, post.surfaceY ?? y, z + post.localZ));
      cloth.count = mesh.count;
      cloth.setColorAt(i, color.set(appearance?.color ?? "#154885"));
      flag.indices.setX(i, bannerCrestIndex(appearance?.crest));
    },
    clear() {
      mesh.count = cloth.count = 0;
    },
    commit() {
      if (!mesh.count) return;
      // Bound repeated model detail when zoomed out over densely held land.
      mesh.geometry = mesh.count > 600 ? simplified : detailed;
      for (const attribute of [mesh.instanceMatrix, cloth.instanceColor!, flag.indices]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    },
    dispose() {
      for (const layer of layers) {
        scene.remove(layer);
        layer.dispose();
        if (layer === cloth) layer.geometry.dispose();
        layer.material.dispose();
      }
      detailed.dispose();
      simplified.dispose();
    }
  };
}
