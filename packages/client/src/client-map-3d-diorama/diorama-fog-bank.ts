// Unexplored land in the Diorama direction is hidden under a cloud bank
// (docs/visual-upgrade/art-directions-2.md, direction 3). The bank is a field
// of overlapping lit puffs that thins to wisps at its edge. It only ever lies
// on unexplored ground, so it cannot cover an ownership line.

import { Color, DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from "three";
import { fbm, smoothstep } from "./diorama-noise.js";
import { dioramaUnexploredDepth } from "./diorama-slice-map.js";
import type { DioramaBounds } from "./diorama-terrain.js";

export type DioramaFogBank = { readonly mesh: InstancedMesh; readonly tick: (seconds: number) => void; readonly dispose: () => void };

type Puff = { readonly x: number; readonly y: number; readonly z: number; readonly radius: number; readonly squash: number; readonly phase: number };

const hash = (x: number, z: number, salt: number): number => {
  const h = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

const SPACING = 0.62;

const layOutPuffs = (bounds: DioramaBounds): Puff[] => {
  const puffs: Puff[] = [];
  for (let gz = Math.floor(bounds.minZ / SPACING); gz < bounds.maxZ / SPACING; gz += 1) {
    for (let gx = Math.floor(bounds.minX / SPACING); gx < bounds.maxX / SPACING; gx += 1) {
      const x = (gx + hash(gx, gz, 1)) * SPACING;
      const z = (gz + hash(gx, gz, 2)) * SPACING;
      const depth = dioramaUnexploredDepth(x, z);
      if (depth <= 0) continue;
      // Thin wisps at the edge, a deep rolling bank further in.
      const body = smoothstep(0, 1.6, depth);
      if (hash(gx, gz, 3) > 0.35 + body * 0.65) continue;
      const billow = fbm(x * 0.35, z * 0.35, 3, 91);
      const radius = (0.4 + 0.85 * body + 0.6 * billow * body) * (0.7 + 0.6 * hash(gx, gz, 4));
      puffs.push({ x, y: 0.45 + body * (0.7 + billow * 1.3) + hash(gx, gz, 5) * 0.25, z, radius, squash: 0.62 + 0.2 * hash(gx, gz, 6), phase: hash(gx, gz, 7) * Math.PI * 2 });
    }
  }
  return puffs;
};

export const createDioramaFogBank = (bounds: DioramaBounds): DioramaFogBank => {
  const puffs = layOutPuffs(bounds);
  const geometry = new IcosahedronGeometry(1, 2);
  // Flat icosphere normals would facet the puffs; a sphere's normal is its position.
  geometry.setAttribute("normal", geometry.getAttribute("position").clone());
  const material = new MeshStandardMaterial({ color: new Color("#f4f7fb"), roughness: 1, metalness: 0, emissive: new Color("#8fa6c4"), emissiveIntensity: 0.22, fog: false });
  // Dithered transparency needs no sorting, so hundreds of overlapping puffs
  // can each fade out at their rim and melt into one soft bank.
  material.alphaHash = true;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vPuffHeight;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPuffHeight = (modelMatrix * instanceMatrix * vec4(position, 1.0)).y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vPuffHeight;")
      .replace(
        "#include <alphahash_fragment>",
        `{
  float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
  diffuseColor.a *= smoothstep(0.02, 0.8, facing);
  // Undersides sit in the bank's own shade.
  diffuseColor.rgb *= mix(vec3(0.7, 0.76, 0.86), vec3(1.0), smoothstep(0.35, 1.7, vPuffHeight));
}
#include <alphahash_fragment>`
      )
      // Clouds scatter light, so the side away from the sun is never dark.
      .replace(
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\nnormal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.3));"
      );
  };
  const mesh = new InstancedMesh(geometry, material, Math.max(1, puffs.length));
  mesh.count = puffs.length;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  const matrix = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3();
  const rotation = new Quaternion();
  const place = (seconds: number): void => {
    puffs.forEach((puff, index) => {
      // The bank breathes: each puff rises, sinks and swells a little.
      const breath = Math.sin(seconds * 0.35 + puff.phase);
      position.set(puff.x + Math.sin(seconds * 0.11 + puff.phase) * 0.06, puff.y + breath * 0.05, puff.z);
      const r = puff.radius * (1 + breath * 0.04);
      scale.set(r, r * puff.squash, r);
      matrix.compose(position, rotation, scale);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  place(0);
  return {
    mesh,
    tick: place,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    }
  };
};
