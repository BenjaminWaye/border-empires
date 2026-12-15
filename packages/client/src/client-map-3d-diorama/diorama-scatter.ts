// Things that stand on the Diorama ground and give plain land its life without
// reading as a resource (owner rule: no fields on ordinary land): dense mixed
// forest, lone trees, and boulders at the foot of the rock. All instanced.

import { Color, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry, type Scene } from "three";
import { applyDioramaCloudShade, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { dioramaBoulderGeometry, dioramaBroadleafShadowGeometry, dioramaConiferShadowGeometry } from "./diorama-flora.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { createDioramaLeafCardTrees } from "./diorama-leaf-card-trees.js";
import { createDioramaTreeSprites, DIORAMA_BROADLEAF, DIORAMA_FIR } from "./diorama-tree-sprites.js";
import { dioramaSurfaceAt } from "./diorama-height.js";
import { dioramaMassifAt, dioramaRavineAt } from "./diorama-massif.js";
import { valueNoise } from "./diorama-noise.js";
import { loadDioramaScan } from "./diorama-scans.js";
import { dioramaBuildings, dioramaOwnershipAt, dioramaUnexploredDepth } from "./diorama-slice-map.js";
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

/** Whether ownership changes within `reach` tiles of a point. */
const nearOwnershipEdge = (x: number, z: number, reach: number): boolean => {
  const here = dioramaOwnershipAt(Math.floor(x), Math.floor(z));
  return ([[reach, 0], [-reach, 0], [0, reach], [0, -reach]] as const).some(([ox, oz]) => {
    const there = dioramaOwnershipAt(Math.floor(x + ox), Math.floor(z + oz));
    return there.state !== here.state || there.owner !== here.owner;
  });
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

export const createDioramaScatter = (scene: Scene, bounds: DioramaBounds, clouds: DioramaCloudUniforms, spriteTrees = false): DioramaScatter => {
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
      // Nothing stands up out of the storm that hides unexplored land.
      if (surface.height < 0.1 || nearBuilding(x, z) || dioramaUnexploredDepth(x, z) > -0.6) continue;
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
      // The forest edge is ragged, with outliers, not the line of a tile.
      const wood = surface.forest + (valueNoise(x * 0.75, z * 0.75, 53) - 0.5) * 0.55;
      const density = Math.max(wood > 0.32 ? 0.2 + Math.min(1, wood) * 0.42 : wood > 0.14 ? 0.05 : 0, copse, 0.004);
      // Trees keep off solid garrison fills and off every ownership edge, so
      // the marks stay readable; only crowns may lean over a line.
      const marked = dioramaOwnershipAt(Math.floor(x), Math.floor(z)).state === 2 || nearOwnershipEdge(x, z, 0.3);
      if (roll < density && !marked) {
        const scale = 0.46 + hash(gx, gz, 6) * 0.26;
        const mixed = valueNoise(x * 0.8, z * 0.8, 23);
        (hash(gx, gz, 7) < 0.25 + mixed * 0.5 ? conifers : broadleaves).push({ x, y: surface.height - 0.01, z, scale, yaw, tint: hash(gx, gz, 8) * 0.6 + valueNoise(x * 0.9, z * 0.9, 31) * 0.4 });
      } else if (roll > 0.9885) {
        // Mostly knee-high stones; now and then a block the size of a house,
        // kept off owned land so it never sits on the ownership marks.
        const size = hash(gx, gz, 5);
        const owned = dioramaOwnershipAt(Math.floor(x), Math.floor(z)).state !== 0;
        // A big block never sits across a border: the ownership outline must stay clear.
        const onBorder = nearOwnershipEdge(x, z, 0.45);
        const scale = !onBorder && size > (owned ? 0.8 : 0.55) ? 0.34 + hash(gx, gz, 12) * 0.36 : 0.1 + size * 0.14;
        boulders.push({ x, y: surface.height, z, scale, yaw, tint: hash(gx, gz, 8) });
      }
    }
  }
  const treeMaterial = new MeshStandardMaterial({ roughness: 0.92 });
  // Boulders wear the same scanned stone as the massif.
  const rockNormal = loadDioramaScan("rock_face_03_nor_gl.jpg");
  rockNormal.repeat.set(2, 1);
  const rockMaterial = new MeshStandardMaterial({ normalMap: rockNormal, roughness: 0.95, color: new Color("#bdb19c") });
  applyDioramaCloudShade(treeMaterial, clouds, DIORAMA_GLSL_NOISE);
  // These tree meshes only cast shadows. What is seen are crowns of leaf
  // cards (diorama-leaf-card-trees.ts), or, for comparison, the earlier
  // baked sprites of scanned trees.
  treeMaterial.colorWrite = false;
  treeMaterial.depthWrite = false;
  const asTree = (t: Placement, height: number): { x: number; y: number; z: number; height: number; turn: number; tint: number } =>
    ({ x: t.x, y: t.y, z: t.z, height, turn: t.yaw / (Math.PI * 2), tint: t.tint });
  const sprites = spriteTrees
    ? [
        createDioramaTreeSprites(DIORAMA_FIR, conifers.map((t) => asTree(t, t.scale * 1.25)), clouds),
        createDioramaTreeSprites(DIORAMA_BROADLEAF, broadleaves.map((t) => asTree(t, t.scale * 0.8)), clouds)
      ]
    : [
        createDioramaLeafCardTrees("fir", conifers.map((t) => asTree(t, t.scale * 1.25)), clouds),
        createDioramaLeafCardTrees("broadleaf", broadleaves.map((t) => asTree(t, t.scale * 0.95)), clouds)
      ];
  scene.add(...sprites.map((sprite) => sprite.mesh));
  applyDioramaCloudShade(rockMaterial, clouds, DIORAMA_GLSL_NOISE);
  const geometries = [dioramaConiferShadowGeometry(), dioramaBroadleafShadowGeometry(), dioramaBoulderGeometry()] as const;
  const meshes = [
    // Shadow shapes are sized to the sprites: fir 1.25 and broadleaf 0.8 of the placement scale.
    toMesh(geometries[0], treeMaterial, conifers.map((t) => ({ ...t, scale: t.scale * 1.25 }))),
    toMesh(geometries[1], treeMaterial, broadleaves.map((t) => ({ ...t, scale: t.scale * 0.8 * 1.15 }))),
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
      for (const sprite of sprites) {
        scene.remove(sprite.mesh);
        sprite.dispose();
      }
      rockMaterial.dispose();
      rockNormal.dispose();
    }
  };
};
