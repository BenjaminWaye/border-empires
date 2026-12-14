// Things that stand on the Diorama ground and give plain land its life without
// reading as a resource (owner rule: no fields on ordinary land): dense mixed
// forest, lone trees, and boulders at the foot of the rock. All instanced.

import {
  BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial,
  Quaternion, Vector3, type Scene
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { applyDioramaCloudShade, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { dioramaSurfaceAt } from "./diorama-height.js";
import { dioramaMassifAt, dioramaRavineAt } from "./diorama-massif.js";
import { valueNoise } from "./diorama-noise.js";
import { DIORAMA_BUILDINGS, dioramaOwnershipAt } from "./diorama-slice-map.js";
import type { DioramaBounds } from "./diorama-terrain.js";

export type DioramaScatter = { readonly treeCount: number; readonly boulderCount: number; readonly dispose: () => void };

const painted = (geometry: BufferGeometry, hex: string): BufferGeometry => {
  const color = new Color(hex);
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  const count = flat.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  flat.setAttribute("color", new BufferAttribute(colors, 3));
  return flat;
};

const merged = (parts: BufferGeometry[]): BufferGeometry => {
  const geometry = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!geometry) throw new Error("diorama scatter: could not merge geometry");
  geometry.computeVertexNormals();
  return geometry;
};

/** Unit-height conifer: trunk and three stacked cones. */
const coniferGeometry = (): BufferGeometry =>
  merged([
    painted(new CylinderGeometry(0.035, 0.05, 0.22, 5).translate(0, 0.11, 0), "#5a4330"),
    painted(new ConeGeometry(0.26, 0.42, 7).translate(0, 0.38, 0), "#2a5f36"),
    painted(new ConeGeometry(0.2, 0.36, 7).translate(0, 0.6, 0), "#2f6a3c"),
    painted(new ConeGeometry(0.13, 0.3, 7).translate(0, 0.82, 0), "#377644")
  ]);

/** Unit-height broadleaf: trunk and a lumpy crown. */
const broadleafGeometry = (): BufferGeometry =>
  merged([
    painted(new CylinderGeometry(0.04, 0.055, 0.34, 5).translate(0, 0.17, 0), "#5f4a34"),
    painted(new IcosahedronGeometry(0.3, 1).scale(1, 0.85, 1).translate(0, 0.58, 0), "#447f3a"),
    painted(new IcosahedronGeometry(0.2, 1).translate(0.16, 0.74, 0.06), "#508c41"),
    painted(new IcosahedronGeometry(0.19, 1).translate(-0.15, 0.7, -0.08), "#3b7034")
  ]);

const boulderGeometry = (): BufferGeometry => {
  const geometry = new IcosahedronGeometry(0.5, 1);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const bump = 0.8 + 0.4 * valueNoise(x * 3 + 5, z * 3 + y * 2, 3);
    position.setXYZ(i, x * bump, Math.max(-0.18, y * bump * 0.7), z * bump);
  }
  return merged([painted(geometry, "#a39a8a")]);
};

const nearBuilding = (x: number, z: number): boolean =>
  DIORAMA_BUILDINGS.some((b) => Math.hypot(x - (b.x + 0.5), z - (b.z + 0.5)) < b.footprintRadius + 0.35);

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
    mesh.setColorAt(index, tint.setScalar(0.72 + p.tint * 0.45));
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
  const CELLS_PER_TILE = 7;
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
        const scale = 0.24 + hash(gx, gz, 6) * 0.14;
        const mixed = valueNoise(x * 0.8, z * 0.8, 23);
        (hash(gx, gz, 7) < 0.25 + mixed * 0.5 ? conifers : broadleaves).push({ x, y: surface.height - 0.01, z, scale, yaw, tint: hash(gx, gz, 8) * 0.6 + valueNoise(x * 0.9, z * 0.9, 31) * 0.4 });
      } else if (roll > 0.997) {
        boulders.push({ x, y: surface.height, z, scale: 0.1 + hash(gx, gz, 5) * 0.14, yaw, tint: hash(gx, gz, 8) });
      }
    }
  }
  const treeMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: false });
  const rockMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  applyDioramaCloudShade(treeMaterial, clouds, DIORAMA_GLSL_NOISE);
  applyDioramaCloudShade(rockMaterial, clouds, DIORAMA_GLSL_NOISE);
  const geometries = [coniferGeometry(), broadleafGeometry(), boulderGeometry()] as const;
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
      rockMaterial.dispose();
    }
  };
};
