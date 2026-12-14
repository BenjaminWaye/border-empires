// The rock of the massif as its own mesh, lit and coloured from the baked
// sculpt (diorama-rock-sculpt.ts): strata ledges and chipped pieces are real
// steps in the mesh, and the fine lighting, cavity shade and worn edges come
// from the bake, which is twice as fine as the mesh.

import { BufferAttribute, BufferGeometry, Color, DataTexture, FloatType, LinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, Vector2 } from "three";
import { DIORAMA_GLSL_CLOUDS, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { dioramaHeightAt, DIORAMA_ROCK_PEDESTAL } from "./diorama-height.js";
import { dioramaMassifAt } from "./diorama-massif.js";
import { dioramaRockBake, dioramaRockSculptAt, ROCK_MAX_X, ROCK_MAX_Z, ROCK_MIN_X, ROCK_MIN_Z } from "./diorama-rock-sculpt.js";

const MESH_CELLS_PER_TILE = 40;

const createGeometry = (): BufferGeometry => {
  const columns = (ROCK_MAX_X - ROCK_MIN_X) * MESH_CELLS_PER_TILE + 1;
  const rows = (ROCK_MAX_Z - ROCK_MIN_Z) * MESH_CELLS_PER_TILE + 1;
  const inside = new Uint8Array(columns * rows);
  const xAt = (i: number): number => ROCK_MIN_X + i / MESH_CELLS_PER_TILE;
  const zAt = (j: number): number => ROCK_MIN_Z + j / MESH_CELLS_PER_TILE;
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < columns; i += 1) {
      const massif = dioramaMassifAt(xAt(i), zAt(j));
      inside[j * columns + i] = massif.rock > 0.3 && massif.rise > 0.06 ? 1 : 0;
    }
  }
  const isInside = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < columns && j < rows && inside[j * columns + i] === 1;
  // Only vertices on or next to rock are needed; the rest are never drawn.
  const index = new Int32Array(columns * rows).fill(-1);
  const positions: number[] = [];
  const indices: number[] = [];
  const vertex = (i: number, j: number): number => {
    const key = j * columns + i;
    const existing = index[key] ?? -1;
    if (existing >= 0) return existing;
    const x = xAt(i);
    const z = zAt(j);
    const ground = dioramaHeightAt(x, z);
    const y = isInside(i, j) ? ground - dioramaMassifAt(x, z).rise * DIORAMA_ROCK_PEDESTAL + dioramaRockSculptAt(x, z).rise : ground - 0.3;
    const created = positions.length / 3;
    positions.push(x, y, z);
    index[key] = created;
    return created;
  };
  for (let j = 0; j < rows - 1; j += 1) {
    for (let i = 0; i < columns - 1; i += 1) {
      if (!isInside(i, j) && !isInside(i + 1, j) && !isInside(i, j + 1) && !isInside(i + 1, j + 1)) continue;
      const a = vertex(i, j);
      const b = vertex(i + 1, j);
      const c = vertex(i, j + 1);
      const d = vertex(i + 1, j + 1);
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
};

const bakeTexture = (data: Float32Array, width: number, height: number): DataTexture => {
  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
};

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vRockPos;
uniform vec3 uRock; uniform vec3 uRockDark; uniform vec3 uScree; uniform vec3 uGrass;
uniform sampler2D uRockShape; uniform sampler2D uRockTone; uniform vec2 uRockOrigin; uniform vec2 uRockSize;
vec3 rockN;
${DIORAMA_GLSL_NOISE}
${DIORAMA_GLSL_CLOUDS}
`;

const FRAGMENT_COLOUR = /* glsl */ `#include <color_fragment>
{
  vec2 p = vRockPos.xz;
  vec2 uv = (p - uRockOrigin) / uRockSize;
  vec4 shape = texture2D(uRockShape, uv);
  vec4 tone = texture2D(uRockTone, uv);
  vec2 nxz = shape.rg * 2.0 - 1.0;
  rockN = normalize(vec3(nxz.x, sqrt(max(0.0, 1.0 - dot(nxz, nxz))), nxz.y));
  float steep = 1.0 - rockN.y;
  float cavity = (shape.b - 0.5) * 2.0;
  float rise = tone.b;
  vec2 gp = p + vec2(vRockPos.y * 0.12, vRockPos.y * 0.08);
  // Stone colour: grey-brown, with whole areas of paler and darker grey.
  vec3 col = mix(uRockDark, uRock, 0.5 + 0.18 * dioFbm(p * 2.4) + 0.12 * dioNoise(gp * 34.0));
  float grey = dot(col, vec3(0.33));
  col = mix(col, vec3(grey) * vec3(0.98, 1.0, 1.04) * 1.1, smoothstep(0.45, 0.7, dioFbm(p * 0.55 + 71.0)) * 0.75);
  col = mix(col, vec3(grey) * 0.7, smoothstep(0.55, 0.8, dioFbm(p * 1.3 + 19.0)) * 0.5);
  // Every stratum and every broken piece is its own shade.
  col *= 0.97 + 0.06 * shape.a;
  col *= 0.84 + 0.32 * tone.r;
  // Baked sculpt: cavities and cracks fall dark, raised edges are worn pale.
  // On near-vertical rock the flat bake smears, so it counts for less there.
  float trust = 1.0 - 0.85 * smoothstep(0.4, 0.8, steep);
  col *= 1.0 - 0.45 * clamp(cavity, 0.0, 1.0) * trust;
  col = mix(col, vec3(0.86, 0.83, 0.77), clamp(-cavity, 0.0, 1.0) * 0.32 * trust);
  // Pits and pale chips.
  col *= 1.0 - 0.18 * smoothstep(0.72, 0.9, dioNoise(gp * 60.0));
  col += 0.04 * smoothstep(0.82, 0.95, dioNoise(gp * 95.0 + 4.0));
  // Risers are darker than ledges.
  col *= mix(1.1, 0.88, smoothstep(0.2, 0.75, steep));
  // Gravel gathers on ledges low down; grass takes the gentle tops.
  float gentle = 1.0 - smoothstep(0.1, 0.36, steep);
  vec3 screeCol = uScree * (0.86 + 0.2 * dioNoise(p * 26.0));
  col = mix(col, screeCol, gentle * (1.0 - smoothstep(0.25, 1.0, rise)) * 0.85);
  col = mix(col, uGrass * (0.85 + 0.3 * dioNoise(p * 9.0)), gentle * smoothstep(0.8, 1.4, rise) * smoothstep(0.34, 0.52, dioFbm(p * 1.4 + 13.0)) * 0.92);
  // Warm where the sun falls, cool where the sky fills in.
  float facing = dot(rockN, normalize(vec3(-17.0, 24.0, 9.0)));
  col *= mix(vec3(0.76, 0.83, 0.98), vec3(1.16, 1.07, 0.92), smoothstep(0.25, 0.75, facing));
  diffuseColor.rgb = col * dioCloudShade(p);
}`;

const FRAGMENT_NORMAL = /* glsl */ `#include <normal_fragment_maps>
{
  // Light the rock from the sculpt, with a fine stone tooth on top.
  vec2 gp = (vRockPos.xz + vec2(vRockPos.y * 0.12, vRockPos.y * 0.08)) * 40.0;
  float n0 = dioNoise(gp);
  vec2 grain = vec2(dioNoise(gp + vec2(0.6, 0.0)) - n0, dioNoise(gp + vec2(0.0, 0.6)) - n0) * 0.22;
  float fade = 1.0 - smoothstep(20.0, 48.0, length(vViewPosition));
  vec3 lit = normalize(rockN + vec3(grain.x, 0.0, grain.y) * fade);
  // The bake is laid flat from above, so it smears on near-vertical rock;
  // there the real mesh surface lights the face.
  float sheer = smoothstep(0.4, 0.8, 1.0 - rockN.y);
  normal = normalize(mix(normalize((viewMatrix * vec4(lit, 0.0)).xyz), normal, sheer * 0.8));
}`;

export type DioramaRock = { readonly mesh: Mesh; readonly triangles: number; readonly dispose: () => void };

export const createDioramaRock = (clouds: DioramaCloudUniforms): DioramaRock => {
  const geometry = createGeometry();
  const bake = dioramaRockBake();
  const shapeTexture = bakeTexture(bake.shape, bake.width, bake.depth);
  const toneTexture = bakeTexture(bake.tone, bake.width, bake.depth);
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clouds, {
      uRock: { value: new Color("#cdbba1") },
      uRockDark: { value: new Color("#5b544c") },
      uScree: { value: new Color("#b8a98f") },
      uGrass: { value: new Color("#6f9a47") },
      uRockShape: { value: shapeTexture },
      uRockTone: { value: toneTexture },
      uRockOrigin: { value: new Vector2(ROCK_MIN_X, ROCK_MIN_Z) },
      uRockSize: { value: new Vector2(ROCK_MAX_X - ROCK_MIN_X, ROCK_MAX_Z - ROCK_MIN_Z) }
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRockPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRockPos = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace("#include <color_fragment>", FRAGMENT_COLOUR)
      .replace("#include <normal_fragment_maps>", FRAGMENT_NORMAL);
  };
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = "diorama-rock";
  return {
    mesh,
    triangles: (geometry.getIndex()?.count ?? 0) / 3,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      shapeTexture.dispose();
      toneTexture.dispose();
    }
  };
};
