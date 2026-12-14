// The Diorama slice ground: one continuous sculpted mesh with no tile steps.
// Colour comes from what the surface is doing, not from tiles: grass with
// lighter and darker patches and bare earth, sand near sea level, rock where
// the massif is steep, scree at its foot.

import { BufferAttribute, BufferGeometry, Color, DataTexture, FloatType, LinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, UnsignedByteType, Vector2 } from "three";
import { DIORAMA_GLSL_CLOUDS, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { dioramaHeightAt, dioramaSurfaceAt } from "./diorama-height.js";
import { dioramaMassifMasks } from "./diorama-massif.js";
import { loadDioramaScan } from "./diorama-scans.js";

export type DioramaBounds = { readonly minX: number; readonly minZ: number; readonly maxX: number; readonly maxZ: number };

export type DioramaTerrain = { readonly mesh: Mesh; readonly dispose: () => void };

const PALETTE = {
  grassLight: "#7fa64d",
  grassDark: "#5b8a41",
  forestFloor: "#3f6a33",
  earth: "#b89b66",
  sand: "#e2cb8c",
  sandWet: "#c4ab74",
  rock: "#c0ae95",
  rockDark: "#5b544c",
  scree: "#b8a98f"
} as const;

const uniformColor = (hex: string): { value: Color } => ({ value: new Color(hex) });

/** 0..1: how far a point sits below the ground around it. Gullies and the
 *  feet of rock faces get a soft dark, which is most of what makes rock read. */
const hollowAt = (x: number, z: number, height: number): number => {
  const r = 0.32;
  const around = (dioramaHeightAt(x + r, z) + dioramaHeightAt(x - r, z) + dioramaHeightAt(x, z + r) + dioramaHeightAt(x, z - r)) / 4;
  return Math.max(0, Math.min(1, (around - height) * 3.2));
};

const buildGeometry = (bounds: DioramaBounds, subdivisions: number, drop: number, hidden?: DioramaBounds): BufferGeometry => {
  const cols = Math.round((bounds.maxX - bounds.minX) * subdivisions);
  const rows = Math.round((bounds.maxZ - bounds.minZ) * subdivisions);
  const vertexCount = (cols + 1) * (rows + 1);
  const positions = new Float32Array(vertexCount * 3);
  const surface = new Float32Array(vertexCount * 4);
  const scree = new Float32Array(vertexCount);
  let v = 0;
  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c <= cols; c += 1) {
      const x = bounds.minX + c / subdivisions;
      const z = bounds.minZ + r / subdivisions;
      const s = dioramaSurfaceAt(x, z);
      positions[v * 3] = x;
      // Under finer ground the coarse mesh is sunk out of the way; its long
      // straight triangles would otherwise poke through steep foothills.
      const covered = hidden !== undefined && x > hidden.minX + 1 && x < hidden.maxX - 1 && z > hidden.minZ + 1 && z < hidden.maxZ - 1;
      positions[v * 3 + 1] = covered ? -3 : s.height - drop;
      positions[v * 3 + 2] = z;
      surface[v * 4] = s.sand;
      surface[v * 4 + 1] = s.mountain;
      surface[v * 4 + 2] = s.forest;
      surface[v * 4 + 3] = s.mountain > 0 ? hollowAt(x, z, s.height) : 0;
      scree[v] = s.scree;
      v += 1;
    }
  }
  const indices = new Uint32Array(cols * rows * 6);
  let i = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + cols + 1;
      const e = d + 1;
      indices[i] = a; indices[i + 1] = d; indices[i + 2] = b;
      indices[i + 3] = b; indices[i + 4] = d; indices[i + 5] = e;
      i += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("aSurface", new BufferAttribute(surface, 4));
  geometry.setAttribute("aScree", new BufferAttribute(scree, 1));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  return geometry;
};

const maskTexture = (data: Uint8Array | Float32Array, width: number, height: number): DataTexture => {
  const texture = new DataTexture(data, width, height, RGBAFormat, data instanceof Float32Array ? FloatType : UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
};

const createMaterial = (clouds: DioramaCloudUniforms, drop: number): MeshStandardMaterial => {
  const masks = dioramaMassifMasks();
  const shapeTexture = maskTexture(masks.shape, masks.width, masks.depth);
  const coverTexture = maskTexture(masks.cover, masks.width, masks.depth);
  const rubbleDiff = loadDioramaScan("gray_rocks_diff.jpg");
  const rubbleNor = loadDioramaScan("gray_rocks_nor_gl.jpg");
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clouds, {
      uDrop: { value: drop },
      uRubbleDiff: { value: rubbleDiff },
      uRubbleNor: { value: rubbleNor },
      uMassifShape: { value: shapeTexture },
      uMassifCover: { value: coverTexture },
      uMassifOrigin: { value: new Vector2(masks.minX, masks.minZ) },
      uMassifSize: { value: new Vector2(masks.sizeX, masks.sizeZ) },
      uGrassLight: uniformColor(PALETTE.grassLight),
      uGrassDark: uniformColor(PALETTE.grassDark),
      uForestFloor: uniformColor(PALETTE.forestFloor),
      uEarth: uniformColor(PALETTE.earth),
      uSand: uniformColor(PALETTE.sand),
      uSandWet: uniformColor(PALETTE.sandWet),
      uRock: uniformColor(PALETTE.rock),
      uRockDark: uniformColor(PALETTE.rockDark),
      uScree: uniformColor(PALETTE.scree)
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aSurface;\nattribute float aScree;\nvarying float vDioScree;\nvarying vec3 vDioPos;\nvarying vec3 vDioNormal;\nvarying vec4 vDioSurface;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDioPos = position;\nvDioNormal = normal;\nvDioSurface = aSurface;\nvDioScree = aScree;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vDioPos;
varying vec3 vDioNormal;
varying vec4 vDioSurface;
varying float vDioScree;
uniform float uDrop;
uniform sampler2D uRubbleDiff; uniform sampler2D uRubbleNor;
uniform sampler2D uMassifShape; uniform sampler2D uMassifCover; uniform vec2 uMassifOrigin; uniform vec2 uMassifSize;
uniform vec3 uGrassLight; uniform vec3 uGrassDark; uniform vec3 uForestFloor; uniform vec3 uEarth;
uniform vec3 uSand; uniform vec3 uSandWet; uniform vec3 uRock; uniform vec3 uRockDark; uniform vec3 uScree;
${DIORAMA_GLSL_NOISE}
${DIORAMA_GLSL_CLOUDS}
// Rock slabs: the surface is split into cells; each cell is one flat slab.
// xy = slab id, z = distance to the slab's edge (0 on a crack).
vec3 dioSlab(vec2 q) {
  vec2 cell = floor(q);
  vec2 f = fract(q);
  float f1 = 8.0;
  float f2 = 8.0;
  vec2 id = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = vec2(dioHash(cell + g), dioHash(cell + g + 17.3));
      vec2 d = g + o - f;
      // Straight-sided measure, so slabs are angular blocks.
      float dist = max(abs(d.x), abs(d.y)) * 0.7 + (abs(d.x) + abs(d.y)) * 0.3;
      if (dist < f1) { f2 = f1; f1 = dist; id = cell + g; } else if (dist < f2) { f2 = dist; }
    }
  }
  return vec3(id, f2 - f1);
}
vec2 dioSlabTilt(vec2 id) { return vec2(dioHash(id + 3.1), dioHash(id + 9.7)) - 0.5; }
// Slab coordinates: height is folded in at a fixed slant so steep faces get
// pattern too. (Following the face normal here was tried and smears the
// slabs into swirls.)
vec2 dioRockCoord(vec3 pos) { return pos.xz + vec2(pos.y * 0.3, pos.y * 0.22); }
// Baked massif detail at a world position. w of the result is 0 outside.
vec2 dioMassifUv(vec2 p) { return (p - uMassifOrigin) / uMassifSize; }
float dioMassifInside(vec2 uv) {
  vec2 edge = min(uv, 1.0 - uv);
  return smoothstep(0.0, 0.02, min(edge.x, edge.y));
}
vec3 dioMassifNormal(vec4 shape) {
  vec2 xz = shape.rg * 2.0 - 1.0;
  return normalize(vec3(xz.x, sqrt(max(0.0, 1.0 - dot(xz, xz))), xz.y));
}
float dioRidge(vec2 q) { float n = 1.0 - abs(dioNoise(q) * 2.0 - 1.0); return n * n; }
float dioRockRelief(vec2 q) {
  return dioRidge(q * vec2(2.2, 3.4)) * 0.6 + dioRidge(q * vec2(5.3, 7.9) + 3.0) * 0.3 + dioRidge(q * 13.0 + 9.0) * 0.1;
}`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
{
  // Fine rock relief the mesh is too coarse to carry: tilt the lighting normal
  // by the slope of a small ridged pattern. Rock only, fading with distance.
  // On the massif the lighting normal comes from the baked carving, which is
  // twice as fine as the mesh, so every gully and rib catches the light.
  vec2 nuv = dioMassifUv(vDioPos.xz);
  vec4 nShape = texture2D(uMassifShape, nuv);
  float onRock = dioMassifInside(nuv) * smoothstep(0.06, 0.4, texture2D(uMassifCover, nuv).b);
  if (onRock > 0.0) {
    vec3 carved = dioMassifNormal(nShape);
    normal = normalize(mix(normal, normalize((viewMatrix * vec4(carved, 0.0)).xyz), onRock));
    // Fine cracks and ribs, stretched down the face.
    // Each slab is a flat face with its own lean; three sizes of slab.
    vec2 rp = dioRockCoord(vDioPos);
    vec2 r2 = vec2(rp.x * 0.8 - rp.y * 0.6, rp.x * 0.6 + rp.y * 0.8);
    vec3 s1 = dioSlab(rp * 1.3);
    vec3 s2 = dioSlab(r2 * 3.6 + 31.0);
    vec3 s3 = dioSlab(rp * 9.5 + 7.0);
    float fade = 1.0 - smoothstep(18.0, 45.0, length(vViewPosition));
    vec2 lean = dioSlabTilt(s1.xy) * 1.15 + dioSlabTilt(s2.xy) * 0.7 * fade + dioSlabTilt(s3.xy) * 0.28 * fade;
    float cliff = smoothstep(0.1, 0.45, 1.0 - carved.y);
    // Chiselled edges: each slab falls away toward its cracks, so one side of
    // every edge catches the sun and the other drops into shade.
    float be = 0.02;
    vec2 g1 = vec2(dioSlab((rp + vec2(be, 0.0)) * 1.3).z - s1.z, dioSlab((rp + vec2(0.0, be)) * 1.3).z - s1.z) / be;
    vec2 g2 = vec2(dioSlab((r2 + vec2(be, 0.0)) * 3.6 + 31.0).z - s2.z, dioSlab((r2 + vec2(0.0, be)) * 3.6 + 31.0).z - s2.z) / be;
    g2 = vec2(g2.x * 0.8 + g2.y * 0.6, -g2.x * 0.6 + g2.y * 0.8);
    vec2 bevel = -clamp(g1, -3.0, 3.0) * (1.0 - smoothstep(0.0, 0.16, s1.z)) * 0.24
      - clamp(g2, -3.0, 3.0) * (1.0 - smoothstep(0.0, 0.2, s2.z)) * 0.16 * fade;
    // Stone grain: a fine rough tooth over everything.
    vec2 gp = vDioPos.xz * 46.0 + vDioPos.y * 23.0;
    float n0 = dioNoise(gp);
    vec2 grain = vec2(dioNoise(gp + vec2(0.6, 0.0)) - n0, dioNoise(gp + vec2(0.0, 0.6)) - n0) * 0.55 * fade;
    vec3 tilt = vec3(lean.x + bevel.x + grain.x, 0.0, lean.y + bevel.y + grain.y) * onRock * (0.3 + 0.7 * cliff);
    normal = normalize(normal + (viewMatrix * vec4(tilt, 0.0)).xyz);
  }
  // Rubble has real relief: the scan's bumps light the scree apron.
  float onScree = smoothstep(0.04, 0.26, vDioSurface.y) * (1.0 - onRock);
  if (onScree > 0.0) {
    vec3 rb = texture2D(uRubbleNor, vDioPos.xz * 0.8).xyz * 2.0 - 1.0;
    float near = 1.0 - smoothstep(22.0, 60.0, length(vViewPosition));
    normal = normalize(normal + (viewMatrix * vec4(rb.x, 0.0, rb.y, 0.0)).xyz * 0.5 * onScree * near);
  }
}`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 p = vDioPos.xz;
  float h = vDioPos.y + uDrop;
  float slope = 1.0 - normalize(vDioNormal).y;
  float broad = dioFbm(p * 0.55);
  float fine = dioFbm(p * 5.0);
  vec3 col = mix(uGrassDark, uGrassLight, smoothstep(0.3, 0.7, broad));
  float bare = smoothstep(0.58, 0.72, dioFbm(p * 0.4 + 31.0));
  col = mix(col, uEarth, bare * 0.7);
  col = mix(col, uForestFloor, smoothstep(0.25, 0.8, vDioSurface.z) * 0.7);
  float tuft = dioNoise(p * 22.0);
  col *= 0.86 + 0.2 * fine + 0.1 * tuft;
  float sandW = max(smoothstep(0.3, 0.65, vDioSurface.x), 1.0 - smoothstep(0.03, 0.12, h));
  vec3 sandCol = mix(uSandWet, uSand, smoothstep(-0.02, 0.07, h)) * (0.94 + 0.12 * fine);
  col = mix(col, sandCol, sandW);
  float m = vDioSurface.y;
  vec2 muv = dioMassifUv(p);
  vec4 shape = texture2D(uMassifShape, muv);
  vec4 cover = texture2D(uMassifCover, muv);
  float onMassif = dioMassifInside(muv) * smoothstep(0.06, 0.4, cover.b);
  vec3 bakedNormal = dioMassifNormal(shape);
  float steep = mix(slope, 1.0 - bakedNormal.y, onMassif);
  // Scree and gravel at the foot and on gentle rock; bare rock where steep.
  // Scree is scanned rubble, at two sizes so the tiling does not show.
  vec3 rubble = mix(texture2D(uRubbleDiff, p * 0.8).rgb, texture2D(uRubbleDiff, p * 0.27 + 0.3).rgb, 0.45);
  // Eased contrast and a warm dusty tone, so it reads as gravel, not static.
  rubble = mix(vec3(dot(rubble, vec3(0.33))), rubble, 0.6);
  rubble = mix(vec3(0.19), rubble, 0.6);
  vec3 screeCol = rubble * vec3(1.12, 1.02, 0.86) * 2.5;
  // The gravel thins out into the grass in ragged tongues, not at a line.
  float reach = m + (dioFbm(p * 1.6 + 3.0) - 0.5) * 0.28 + (dioNoise(p * 7.0) - 0.5) * 0.08;
  col = mix(col, screeCol, smoothstep(0.1, 0.34, reach));
  float warm = dioFbm(p * 0.35 + 5.0);
  float grit = dioNoise(p * 38.0 + h * 21.0);
  vec3 rockCol = mix(uRockDark, uRock, 0.5 + 0.22 * fine + 0.16 * warm + 0.12 * grit);
  rockCol = mix(rockCol, rockCol * vec3(1.07, 0.99, 0.9), warm);
  // Hard layers show as faint bands across the faces.
  float layer = dioNoise(p * vec2(2.2, 0.7) + dioNoise(p * 0.8) * 1.5);
  rockCol *= 0.94 + 0.12 * layer * smoothstep(0.25, 0.6, steep);
  // Each chip of rock is a slightly different shade.
  vec2 rq = dioRockCoord(vDioPos);
  vec2 rq2 = vec2(rq.x * 0.8 - rq.y * 0.6, rq.x * 0.6 + rq.y * 0.8);
  vec3 sl1 = dioSlab(rq * 1.3);
  vec3 sl2 = dioSlab(rq2 * 3.6 + 31.0);
  vec3 sl3 = dioSlab(rq * 9.5 + 7.0);
  // Patches of different greys: whole areas of cool pale grey, mid grey and
  // dark grey-brown, with each slab a shade of its own on top.
  float patchA = dioFbm(p * 0.55 + 71.0);
  float patchB = dioFbm(p * 1.3 + 19.0);
  float grey = dot(rockCol, vec3(0.33));
  rockCol = mix(rockCol, vec3(grey) * vec3(0.98, 1.0, 1.04) * 1.12, smoothstep(0.45, 0.7, patchA) * 0.8);
  rockCol = mix(rockCol, vec3(grey) * 0.68, smoothstep(0.55, 0.8, patchB) * 0.6);
  rockCol *= 0.84 + 0.32 * dioHash(sl1.xy);
  rockCol *= 0.9 + 0.2 * dioHash(sl2.xy);
  rockCol *= 0.94 + 0.12 * dioHash(sl3.xy);
  // Cracks between slabs, and pitting and pebbles on their faces.
  // Cracks come and go along their length; only some are deep.
  float crackKeep = smoothstep(0.35, 0.75, dioFbm(p * 1.7 + 41.0));
  float cracks = max(max((1.0 - smoothstep(0.0, 0.035, sl1.z)) * 0.4 * crackKeep, (1.0 - smoothstep(0.0, 0.05, sl2.z)) * 0.22 * crackKeep), (1.0 - smoothstep(0.0, 0.08, sl3.z)) * 0.1);
  rockCol *= 1.0 - cracks;
  float pits = smoothstep(0.72, 0.9, dioNoise(p * 55.0 + h * 30.0));
  rockCol *= 1.0 - 0.22 * pits;
  rockCol += 0.05 * smoothstep(0.8, 0.95, dioNoise(p * 90.0 + 4.0));
  // Cliffs are darker than the slopes below them.
  rockCol *= mix(1.08, 0.72, smoothstep(0.3, 0.8, steep));
  float rockW = max(smoothstep(0.1, 0.3, m) * smoothstep(0.14, 0.4, steep + fine * 0.1), onMassif * smoothstep(0.12, 0.34, steep + fine * 0.08));
  col = mix(col, rockCol, rockW);
  // Gravel that erosion laid down: fans at the foot and the floors of gullies.
  float gravel = max(smoothstep(0.12, 0.6, vDioScree), dioMassifInside(muv) * smoothstep(0.1, 0.5, cover.r));
  // Settled gravel fades out with the apron, so no hard-edged plate of it
  // lies on the grass.
  col = mix(col, screeCol, gravel * smoothstep(0.1, 0.34, reach) * (1.0 - smoothstep(0.45, 0.7, steep)) * 0.9);
  // Thin grass holds on to gentle shoulders and ledges.
  float ledge = smoothstep(0.4, 0.8, m) * (1.0 - smoothstep(0.1, 0.3, steep)) * smoothstep(0.42, 0.62, dioFbm(p * 1.4 + 13.0));
  col = mix(col, mix(uGrassDark, uGrassLight, fine) * 0.9, ledge * 0.85);
  // The masks: hollows sit in shade, sharp edges are worn pale, and the
  // lines water ran down are stained dark.
  float hollow = (shape.b - 0.5) * 2.0;
  col *= mix(1.0, 1.0 - 0.88 * clamp(hollow * 1.3, 0.0, 1.0) + 0.38 * clamp(-hollow * 1.3, 0.0, 1.0), onMassif);
  // Sunlit stone is warm and a touch bleached; stone in shade picks up the
  // blue of the sky. This is what separates one face from the next.
  float facing = dot(bakedNormal, normalize(vec3(-20.0, 15.0, 8.0)));
  vec3 sunTone = vec3(1.1, 1.03, 0.9);
  vec3 shadeTone = vec3(0.74, 0.82, 0.98);
  col *= mix(vec3(1.0), mix(shadeTone, sunTone, smoothstep(0.25, 0.75, facing)), onMassif * rockW);
  col *= 1.0 - 0.2 * smoothstep(0.45, 0.9, shape.a) * onMassif;
  col *= 1.0 - 0.6 * vDioSurface.w * smoothstep(0.05, 0.3, m) * (1.0 - onMassif);
  diffuseColor.rgb = col * dioCloudShade(p);
}`
      );
  };
  material.addEventListener("dispose", () => {
    shapeTexture.dispose();
    coverTexture.dispose();
    rubbleDiff.dispose();
    rubbleNor.dispose();
  });
  return material;
};

export type DioramaTerrainOptions = {
  /** Mesh cells per tile. */
  readonly subdivisions?: number;
  /** Lowers the whole mesh; used by the coarse surround so it sits under the fine mesh. */
  readonly drop?: number;
  /** Area drawn by a finer terrain; this mesh is sunk below it there. */
  readonly hidden?: DioramaBounds;
};

export const createDioramaTerrain = (bounds: DioramaBounds, clouds: DioramaCloudUniforms, options: DioramaTerrainOptions = {}): DioramaTerrain => {
  const geometry = buildGeometry(bounds, options.subdivisions ?? 12, options.drop ?? 0, options.hidden);
  const material = createMaterial(clouds, options.drop ?? 0);
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = (options.drop ?? 0) === 0;
  mesh.name = "diorama-terrain";
  return {
    mesh,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    }
  };
};
