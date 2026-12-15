// Things that stand on the Diorama ground and give plain land its life without
// reading as a resource (owner rule: no fields on ordinary land): dense mixed
// forest, lone trees, and boulders at the foot of the rock. All instanced.

import { Color, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry, type Scene } from "three";
import { applyDioramaCloudShade, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { dioramaBoulderGeometry, dioramaBroadleafGeometry, dioramaConiferGeometry } from "./diorama-flora.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { dioramaSurfaceAt } from "./diorama-height.js";
import { dioramaMassifAt, dioramaRavineAt } from "./diorama-massif.js";
import { valueNoise } from "./diorama-noise.js";
import { loadDioramaScan } from "./diorama-scans.js";
import { dioramaBuildings, dioramaOwnershipAt } from "./diorama-slice-map.js";
import type { DioramaBounds } from "./diorama-terrain.js";

export type DioramaScatter = { readonly treeCount: number; readonly boulderCount: number; readonly dispose: () => void };

const nearBuilding = (x: number, z: number): boolean =>
  dioramaBuildings().some((b) => Math.hypot(x - (b.x + 0.5), z - (b.z + 0.5)) < b.footprintRadius + 0.35);

const hash = (x: number, z: number, salt: number): number => {
  const h = Math.sin(x * 127.1 + z * 311.7 + salt * 53.3) * 43758.5453;
  return h - Math.floor(h);
};

const smoothstep01 = (t: number): number => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

type Placement = { readonly x: number; readonly y: number; readonly z: number; readonly scale: number; readonly yaw: number; readonly tint: number };

const toMesh = (geometry: BufferGeometry, material: MeshStandardMaterial, placements: ReadonlyArray<Placement>): InstancedMesh => {
  const mesh = new InstancedMesh(geometry, material, Math.max(1, placements.length));
  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const tint = new Color();
  placements.forEach((p, index) => {
    quaternion.setFromAxisAngle(up, p.yaw);
    matrix.compose(new Vector3(p.x, p.y, p.z), quaternion, new Vector3(p.scale, p.scale, p.scale));
    mesh.setMatrixAt(index, matrix);
    mesh.setColorAt(index, tint.setScalar(0.74 + p.tint * 0.36));
  });
  mesh.count = placements.length;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
};

export const createDioramaScatter = (scene: Scene, bounds: DioramaBounds, clouds: DioramaCloudUniforms): DioramaScatter => {
  const conifers: Placement[] = [];
  const broadleaves: Placement[] = [];
  const boulders: Placement[] = [];
  const CELLS_PER_TILE = 5;
  const step = 1 / CELLS_PER_TILE;
  for (let gz = bounds.minZ * CELLS_PER_TILE; gz < bounds.maxZ * CELLS_PER_TILE; gz += 1) {
    for (let gx = bounds.minX * CELLS_PER_TILE; gx < bounds.maxX * CELLS_PER_TILE; gx += 1) {
      const x = (gx + 0.15 + hash(gx, gz, 1) * 0.7) * step;
      const z = (gz + 0.15 + hash(gx, gz, 2) * 0.7) * step;
      const surface = dioramaSurfaceAt(x, z);
      if (surface.height < 0.1 || nearBuilding(x, z)) continue;
      const roll = hash(gx, gz, 3);
      const yaw = hash(gx, gz, 4) * Math.PI * 2;
      if (surface.mountain > 0.02) {
        // Fallen rock collects in groups below ravines, where it would come
        // down; elsewhere the foot of the mountain has only the odd stone.
        // Never on owned land, where it would sit on the ownership marks.
        // Only on open ground: under the rock mesh they would be hidden.
        if (dioramaMassifAt(x, z).rock < 0.25 && dioramaOwnershipAt(Math.floor(x), Math.floor(z)).state === 0) {
          const ravine = dioramaRavineAt(x, z);
          // Tight clumps inside each fall zone, with bare gravel between them.
          const group = ravine * smoothstep01((valueNoise(x * 2.1, z * 2.1, 77) - 0.42) / 0.3);
          if (roll < 0.006 + group * 0.75) {
            // Mostly small stones; a block or two in the middle of a group.
            const big = hash(gx, gz, 5);
            boulders.push({ x, y: surface.height, z, scale: 0.045 + big * big * (0.05 + 0.26 * group), yaw, tint: hash(gx, gz, 8) });
          }
        }
        continue;
      }
      if (surface.sand > 0.4) continue;
      // Dense inside forest, thinning at its edge, with rare lone trees and
      // small copses out on the grass.
      const copse = valueNoise(x * 0.5, z * 0.5, 17) > 0.76 ? 0.22 : 0;
      const density = Math.max(surface.forest > 0.3 ? 0.3 + surface.forest * 0.6 : 0, copse, 0.004);
      if (roll < density) {
        const scale = 0.36 + hash(gx, gz, 6) * 0.2;
        const mixed = valueNoise(x * 0.8, z * 0.8, 23);
        (hash(gx, gz, 7) < 0.25 + mixed * 0.5 ? conifers : broadleaves).push({ x, y: surface.height - 0.01, z, scale, yaw, tint: hash(gx, gz, 8) * 0.6 + valueNoise(x * 0.9, z * 0.9, 31) * 0.4 });
      } else if (roll > 0.994) {
        // Mostly knee-high stones; now and then a block the size of a house,
        // kept off owned land so it never sits on the ownership marks.
        const size = hash(gx, gz, 5);
        const owned = dioramaOwnershipAt(Math.floor(x), Math.floor(z)).state !== 0;
        const scale = size > 0.72 && !owned ? 0.34 + (size - 0.72) * 1.1 : 0.1 + size * 0.14;
        boulders.push({ x, y: surface.height, z, scale, yaw, tint: hash(gx, gz, 8) });
      }
    }
  }
  const treeMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  // Boulders wear the same scanned stone as the massif.
  const rockNormal = loadDioramaScan("rock_face_03_nor_gl.jpg");
  rockNormal.repeat.set(2, 1);
  const rockMaterial = new MeshStandardMaterial({ normalMap: rockNormal, roughness: 0.95, color: new Color("#a79d8c") });
  applyDioramaCloudShade(treeMaterial, clouds, DIORAMA_GLSL_NOISE);
  // Scanned foliage breaks the smooth crowns into leaf clumps with relief.
  const leafDiff = loadDioramaScan("leafy_grass_diff.jpg");
  const leafNor = loadDioramaScan("leafy_grass_nor_gl.jpg");
  const shadeTrees = treeMaterial.onBeforeCompile;
  treeMaterial.onBeforeCompile = (shader, renderer) => {
    shadeTrees.call(treeMaterial, shader, renderer);
    Object.assign(shader.uniforms, { uLeafDiff: { value: leafDiff }, uLeafNor: { value: leafNor } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLeafPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLeafPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLeafPos;\nuniform sampler2D uLeafDiff; uniform sampler2D uLeafNor;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec3 q = vLeafPos * 2.6;
  vec3 leaf = (texture2D(uLeafDiff, q.xz).rgb + texture2D(uLeafDiff, q.xy + 0.37).rgb + texture2D(uLeafDiff, q.zy + 0.71).rgb) / 3.0;
  float clump = dot(leaf, vec3(0.3, 0.5, 0.2)) / 0.22;
  // Leaf clumps catch light; the gaps between them fall into shade.
  float gaps = dioNoise(vLeafPos.xz * 21.0 + vLeafPos.y * 9.0) * 0.6 + dioNoise(vLeafPos.xy * 43.0 + vLeafPos.z * 17.0) * 0.4;
  diffuseColor.rgb *= clamp(0.35 + clump * clump * 0.75, 0.3, 1.9) * (0.5 + 0.95 * smoothstep(0.2, 0.75, gaps));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 1.12, 0.6), smoothstep(0.72, 0.9, gaps) * 0.5);
}`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
{
  vec3 q = vLeafPos * 2.6;
  vec3 bump = (texture2D(uLeafNor, q.xz).xyz + texture2D(uLeafNor, q.xy + 0.37).xyz) - 1.0;
  normal = normalize(normal + (viewMatrix * vec4(bump.x, bump.y * 0.5, bump.y, 0.0)).xyz * 0.9);
}`
      );
  };
  applyDioramaCloudShade(rockMaterial, clouds, DIORAMA_GLSL_NOISE);
  const geometries = [dioramaConiferGeometry(), dioramaBroadleafGeometry(), dioramaBoulderGeometry()] as const;
  const meshes = [
    toMesh(geometries[0], treeMaterial, conifers),
    toMesh(geometries[1], treeMaterial, broadleaves),
    toMesh(geometries[2], rockMaterial, boulders)
  ];
  scene.add(...meshes);
  return {
    treeCount: conifers.length + broadleaves.length,
    boulderCount: boulders.length,
    dispose: () => {
      scene.remove(...meshes);
      for (const geometry of geometries) geometry.dispose();
      treeMaterial.dispose();
      leafDiff.dispose();
      leafNor.dispose();
      rockMaterial.dispose();
      rockNormal.dispose();
    }
  };
};
