// The rock of the massif as its own mesh, lit and coloured from the baked
// sculpt (diorama-rock-sculpt.ts): strata ledges and chipped pieces are real
// steps in the mesh, and the fine lighting, cavity shade and worn edges come
// from the bake, which is twice as fine as the mesh.

import {
  BufferAttribute, BufferGeometry, Color, DataTexture, FloatType, LinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, Vector2
} from "three";
import { DIORAMA_GLSL_CLOUDS, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { dioramaSurfaceAt, DIORAMA_ROCK_PEDESTAL } from "./diorama-height.js";
import { dioramaBuriedHeight } from "./diorama-storm-drape.js";
import { dioramaMassifAt } from "./diorama-massif.js";
import { loadDioramaScan } from "./diorama-scans.js";
import { dioramaRockBake, dioramaRockSculptAt } from "./diorama-rock-sculpt.js";
import { dioramaRockRegion } from "./diorama-slice-map.js";

const MESH_CELLS_PER_TILE = 40;

const createGeometry = (sunk: boolean): BufferGeometry => {
  const { minX: ROCK_MIN_X, minZ: ROCK_MIN_Z, maxX: ROCK_MAX_X, maxZ: ROCK_MAX_Z } = dioramaRockRegion();
  const columns = (ROCK_MAX_X - ROCK_MIN_X) * MESH_CELLS_PER_TILE + 1;
  const rows = (ROCK_MAX_Z - ROCK_MIN_Z) * MESH_CELLS_PER_TILE + 1;
  const inside = new Uint8Array(columns * rows);
  const xAt = (i: number): number => ROCK_MIN_X + i / MESH_CELLS_PER_TILE;
  const zAt = (j: number): number => ROCK_MIN_Z + j / MESH_CELLS_PER_TILE;
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < columns; i += 1) {
      const massif = dioramaMassifAt(xAt(i), zAt(j));
      if (massif.rock <= 0.3 || massif.rise <= 0.06) continue;
      // Rock the ground has buried is left out, so no thin plate of it lies
      // on the grass where the foothill runs out. A little below ground is
      // kept so rock and ground meet along a natural line, not a mesh edge.
      const cover = massif.rise * DIORAMA_ROCK_PEDESTAL + dioramaSurfaceAt(xAt(i), zAt(j)).foothill;
      inside[j * columns + i] = dioramaRockSculptAt(xAt(i), zAt(j)).rise > cover - 0.06 ? 1 : 0;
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
    // The rock stands on the plain; the foothill banks up over its foot.
    const surface = dioramaSurfaceAt(x, z);
    const ground = surface.height - surface.foothill;
    const y = isInside(i, j) ? ground - dioramaMassifAt(x, z).rise * DIORAMA_ROCK_PEDESTAL + dioramaRockSculptAt(x, z).rise : ground - 0.3;
    const created = positions.length / 3;
    positions.push(x, sunk ? dioramaBuriedHeight(x, z, y) : y, z);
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
varying vec3 vRockMeshN;
uniform sampler2D uStoneDiff; uniform sampler2D uStoneNor; uniform sampler2D uStoneArm;
uniform sampler2D uRubbleDiff; uniform sampler2D uRubbleNor; uniform sampler2D uRubbleArm;
vec3 rockW; vec3 rockGeoN; vec3 rockArm; vec3 rockBump; float rockRubble;
// A scanned texture laid on from three sides and blended by which way the
// surface faces, so it keeps its true scale on a cliff.
vec4 rockTri(sampler2D map, vec3 pos, float scale) {
  return texture2D(map, pos.zy * scale) * rockW.x + texture2D(map, pos.xz * scale) * rockW.y + texture2D(map, pos.xy * scale) * rockW.z;
}
vec3 rockTriBump(sampler2D map, vec3 pos, float scale) {
  vec3 tx = texture2D(map, pos.zy * scale).xyz * 2.0 - 1.0;
  vec3 ty = texture2D(map, pos.xz * scale).xyz * 2.0 - 1.0;
  vec3 tz = texture2D(map, pos.xy * scale).xyz * 2.0 - 1.0;
  return vec3(0.0, tx.y, tx.x) * rockW.x + vec3(ty.x, 0.0, ty.y) * rockW.y + vec3(tz.x, tz.y, 0.0) * rockW.z;
}
uniform vec3 uRock; uniform vec3 uRockDark; uniform vec3 uScree; uniform vec3 uGrass; uniform float uRockPainted;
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
  // Which way the real surface faces: the sculpt on slopes, the mesh on
  // sheer rock where the flat bake smears.
  float sheer = smoothstep(0.4, 0.8, steep);
  rockGeoN = normalize(mix(rockN, normalize(vRockMeshN), sheer * 0.8));
  rockW = pow(abs(rockGeoN), vec3(4.0));
  rockW /= rockW.x + rockW.y + rockW.z;
  // Scanned stone at two sizes, so the tiling never shows.
  vec3 stone = rockTri(uStoneDiff, vRockPos, 0.55).rgb;
  vec3 stoneFar = rockTri(uStoneDiff, vRockPos, 0.17).rgb;
  stone = mix(stone, stoneFar, 0.5);
  // A third, fine copy carries the grain you see up close.
  float fine = dot(rockTri(uStoneDiff, vRockPos, 1.9).rgb, vec3(0.33));
  rockArm = rockTri(uStoneArm, vRockPos, 0.55).rgb;
  rockBump = rockTriBump(uStoneNor, vRockPos, 0.55) + rockTriBump(uStoneNor, vRockPos, 1.9) * 0.6;
  // The scan is a warm brown; this rock is grey-brown and paler.
  float lum = dot(stone, vec3(0.3, 0.55, 0.15));
  // Contrast within the scan is eased so the mountain reads by its shapes.
  stone = mix(vec3(lum), stone, 0.8);
  stone = mix(vec3(0.2), stone, 0.88);
  vec3 col = mix(stone, vec3(dot(stone, vec3(0.33))) * vec3(1.08, 1.02, 0.93), 0.62) * 3.5;
  col *= clamp(mix(1.0, fine / 0.2, 0.35), 0.7, 1.3);
  // Whole areas of paler and darker grey, and each broken piece its own shade.
  float grey = dot(col, vec3(0.33));
  col = mix(col, vec3(grey) * vec3(0.98, 1.0, 1.04) * 1.1, smoothstep(0.45, 0.7, dioFbm(p * 0.55 + 71.0)) * 0.6);
  col = mix(col, vec3(grey) * 0.72, smoothstep(0.55, 0.8, dioFbm(p * 1.3 + 19.0)) * 0.45);
  col *= 0.97 + 0.06 * shape.a;
  // Baked sculpt and the scan's own occlusion: cavities fall dark, raised
  // edges are worn pale.
  float trust = 1.0 - 0.85 * sheer;
  // Shades baked flat from above smear into vertical streaks on a cliff.
  col *= 1.0 + (0.28 * tone.r - 0.14) * trust;
  col *= 1.0 - 0.42 * clamp(cavity, 0.0, 1.0) * trust;
  col = mix(col, vec3(0.86, 0.83, 0.77), clamp(-cavity, 0.0, 1.0) * 0.28 * trust);
  col *= mix(1.0, rockArm.r, 0.6 * (1.0 - 0.6 * sheer));
  col *= mix(1.06, 0.94, smoothstep(0.2, 0.75, steep));
  // Painted look (owner, 2026-12-15: match the stylised trees). The way
  // stylised rock is done: big clean planes in a few tones, a light-to-dark
  // run from top to foot, raised edges worn pale and cracks drawn dark from
  // the baked masks, and no photographic grain.
  {
    vec3 paint = mix(vec3(0.37, 0.31, 0.25), vec3(0.67, 0.58, 0.45), smoothstep(0.0, 1.5, rise));
    // Broad washes of warmer and cooler stone, and faint beds across the face.
    paint *= mix(vec3(0.9, 0.95, 1.04), vec3(1.1, 1.03, 0.92), smoothstep(0.35, 0.65, dioFbm(p * 0.5 + 71.0)));
    paint *= 0.94 + 0.1 * smoothstep(0.35, 0.65, fract(vRockPos.y * 2.6 + dioFbm(p * 0.7 + 5.0) * 1.6));
    paint *= 1.0 - 0.5 * clamp(cavity, 0.0, 1.0) * trust;
    paint = mix(paint, vec3(0.8, 0.76, 0.66), clamp(-cavity, 0.0, 1.0) * 0.5 * trust);
    // The scan's coarsest shadows only, as drawn cracks.
    float crack = 1.0 - smoothstep(0.42, 0.7, rockTri(uStoneArm, vRockPos, 0.2).r);
    paint *= 1.0 - 0.2 * crack;
    col = mix(col, paint, uRockPainted);
  }
  // The foot of the rock is dusted with the gravel it stands in.
  col = mix(col, vec3(dot(col, vec3(0.33))) * vec3(1.06, 1.0, 0.9) * 1.12, (1.0 - smoothstep(0.0, 0.45, rise)) * 0.55);
  // Rubble lies on ledges low down; grass takes the gentle tops.
  float gentle = 1.0 - smoothstep(0.1, 0.36, steep);
  rockRubble = gentle * (1.0 - smoothstep(0.25, 1.0, rise)) * 0.9;
  vec3 rubble = texture2D(uRubbleDiff, p * 1.5).rgb;
  float rubbleLum = dot(rubble, vec3(0.33));
  vec3 rubbleCol = mix(mix(rubble, vec3(rubbleLum), 0.5) * vec3(1.04, 1.0, 0.94) * 2.3, vec3(0.5, 0.46, 0.39) * (0.9 + 0.2 * dioNoise(p * 6.0)), uRockPainted);
  col = mix(col, rubbleCol, rockRubble);
  col = mix(col, uGrass * (0.85 + 0.3 * dioNoise(p * 9.0)) * mix(0.7 + 0.6 * lum * 2.0, 1.0, uRockPainted), gentle * smoothstep(0.8, 1.4, rise) * smoothstep(0.34, 0.52, dioFbm(p * 1.4 + 13.0)) * 0.92);
  // Warm where the sun falls, cool where the sky fills in.
  float facing = dot(rockGeoN, normalize(vec3(-20.0, 15.0, 8.0)));
  // Painted: light falls in three flat tones instead of a smooth ramp.
  float tones = mix(smoothstep(0.1, 0.7, facing), smoothstep(0.02, 0.14, facing) * 0.5 + smoothstep(0.42, 0.56, facing) * 0.5, uRockPainted);
  col *= mix(mix(vec3(0.8, 0.87, 1.04), vec3(0.66, 0.74, 0.98), uRockPainted), vec3(1.22, 1.1, 0.92), tones);
  diffuseColor.rgb = col * dioCloudShade(p);
}`;

const FRAGMENT_NORMAL = /* glsl */ `#include <normal_fragment_maps>
{
  // Light the rock from the sculpt (the mesh itself on sheer faces), then
  // add the scan's own surface relief.
  float fade = 1.0 - smoothstep(22.0, 60.0, length(vViewPosition));
  vec3 rubbleBump = texture2D(uRubbleNor, vRockPos.xz * 1.5).xyz * 2.0 - 1.0;
  vec3 bump = mix(rockBump, vec3(rubbleBump.x, 0.0, rubbleBump.y), rockRubble);
  vec3 lit = normalize(rockGeoN + bump * mix(0.75, 0.08, uRockPainted) * fade);
  normal = normalize((viewMatrix * vec4(lit, 0.0)).xyz);
}`;

const FRAGMENT_ROUGHNESS = /* glsl */ `#include <roughnessmap_fragment>
roughnessFactor = clamp(mix(rockArm.g, texture2D(uRubbleArm, vRockPos.xz * 1.5).g, rockRubble), 0.55, 1.0);`;

export type DioramaRock = { readonly mesh: Mesh; readonly triangles: number; readonly dispose: () => void };

export const createDioramaRock = (clouds: DioramaCloudUniforms, scanned = false, sunk = false): DioramaRock => {
  const geometry = createGeometry(sunk);
  const bake = dioramaRockBake();
  const shapeTexture = bakeTexture(bake.shape, bake.width, bake.depth);
  const toneTexture = bakeTexture(bake.tone, bake.width, bake.depth);
  const scans = {
    uStoneDiff: loadDioramaScan("rock_face_03_diff.jpg"),
    uStoneNor: loadDioramaScan("rock_face_03_nor_gl.jpg"),
    uStoneArm: loadDioramaScan("rock_face_03_arm.jpg"),
    uRubbleDiff: loadDioramaScan("gray_rocks_diff.jpg"),
    uRubbleNor: loadDioramaScan("gray_rocks_nor_gl.jpg"),
    uRubbleArm: loadDioramaScan("gray_rocks_arm.jpg")
  };
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clouds, {
      uRock: { value: new Color("#cdbba1") },
      uRockDark: { value: new Color("#5b544c") },
      uScree: { value: new Color("#b8a98f") },
      uGrass: { value: new Color("#5f8440") },
      uRockPainted: { value: scanned ? 0 : 1 },
      uRockShape: { value: shapeTexture },
      uRockTone: { value: toneTexture },
      uRockOrigin: { value: new Vector2(bake.minX, bake.minZ) },
      uRockSize: { value: new Vector2(bake.sizeX, bake.sizeZ) },
      ...Object.fromEntries(Object.entries(scans).map(([name, texture]) => [name, { value: texture }]))
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRockPos;\nvarying vec3 vRockMeshN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRockPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvRockMeshN = normalize(mat3(modelMatrix) * normal);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace("#include <color_fragment>", FRAGMENT_COLOUR)
      .replace("#include <normal_fragment_maps>", FRAGMENT_NORMAL)
      .replace("#include <roughnessmap_fragment>", FRAGMENT_ROUGHNESS);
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
      for (const texture of Object.values(scans)) texture.dispose();
    }
  };
};
