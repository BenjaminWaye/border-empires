// The Diorama slice ground: one continuous sculpted mesh with no tile steps.
// Colour comes from what the surface is doing, not from tiles: grass with
// lighter and darker patches and bare earth, sand near sea level, rock where
// the massif is steep, scree at its foot.

import { BufferAttribute, BufferGeometry, Color, DataTexture, FloatType, LinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, UnsignedByteType, Vector2, Vector3 } from "three";
import { DIORAMA_GLSL_CLOUDS, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { dioramaHeightAt, dioramaSurfaceAt } from "./diorama-height.js";
import { dioramaMassifMasks } from "./diorama-massif.js";
import { dioramaBuildings } from "./diorama-slice-map.js";
import { loadDioramaScan } from "./diorama-scans.js";

export type DioramaBounds = { readonly minX: number; readonly minZ: number; readonly maxX: number; readonly maxZ: number };

export type DioramaTerrain = { readonly mesh: Mesh; readonly dispose: () => void };

const PALETTE = {
  grassLight: "#97bb5c",
  grassDark: "#679b4d",
  forestFloor: "#3f6a33",
  earth: "#e0cd98",
  sand: "#f1dfab",
  sandWet: "#d6bf8a",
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
  const scans = [loadDioramaScan("leafy_grass_diff.jpg"), loadDioramaScan("leafy_grass_nor_gl.jpg"), loadDioramaScan("aerial_beach_01_diff.jpg"), loadDioramaScan("aerial_beach_01_nor_gl.jpg")] as const;
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clouds, {
      uDrop: { value: drop },
      uPaintedRock: { value: 1 },
      uRubbleDiff: { value: rubbleDiff },
      uRubbleNor: { value: rubbleNor },
      uGrassDiff: { value: scans[0] },
      uGrassNor: { value: scans[1] },
      uBeachDiff: { value: scans[2] },
      uBeachNor: { value: scans[3] },
      uMassifShape: { value: shapeTexture },
      uMassifCover: { value: coverTexture },
      uMassifOrigin: { value: new Vector2(masks.minX, masks.minZ) },
      uMassifSize: { value: new Vector2(masks.sizeX, masks.sizeZ) },
      uGrassLight: uniformColor(PALETTE.grassLight),
      uGrassDark: uniformColor(PALETTE.grassDark),
      uForestFloor: uniformColor(PALETTE.forestFloor),
      uEarth: uniformColor(PALETTE.earth),
      uWorn: { value: wornPatches() },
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
uniform float uDrop; uniform float uPaintedRock;
uniform sampler2D uRubbleDiff; uniform sampler2D uRubbleNor;
uniform sampler2D uGrassDiff; uniform sampler2D uGrassNor; uniform sampler2D uBeachDiff; uniform sampler2D uBeachNor;
uniform sampler2D uMassifShape; uniform sampler2D uMassifCover; uniform vec2 uMassifOrigin; uniform vec2 uMassifSize;
uniform vec3 uGrassLight; uniform vec3 uGrassDark; uniform vec3 uForestFloor; uniform vec3 uEarth; uniform vec3 uWorn[4];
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
  // Rubble has real relief: the scan's bumps light the scree apron.
  float onScree = max(smoothstep(0.04, 0.26, vDioSurface.y), onRock);
  if (onScree > 0.0) {
    vec3 rb = texture2D(uRubbleNor, vDioPos.xz * 0.8).xyz * 2.0 - 1.0;
    float near = 1.0 - smoothstep(22.0, 60.0, length(vViewPosition));
    normal = normalize(normal + (viewMatrix * vec4(rb.x, 0.0, rb.y, 0.0)).xyz * mix(0.5, 0.12, uPaintedRock) * onScree * near);
  }
  // Scanned turf and beach sand give the rest of the ground real relief too.
  float nSand = max(smoothstep(0.18, 0.5, vDioSurface.x), 1.0 - smoothstep(0.03, 0.12, vDioPos.y + uDrop));
  vec3 gb = mix(texture2D(uGrassNor, vDioPos.xz * 1.1).xyz * 2.0 - 1.0, texture2D(uBeachNor, vDioPos.xz * 0.7).xyz * 2.0 - 1.0, nSand);
  float nearGround = 1.0 - smoothstep(18.0, 46.0, length(vViewPosition));
  normal = normalize(normal + (viewMatrix * vec4(gb.x, 0.0, gb.y, 0.0)).xyz * mix(0.55, 0.3, nSand) * mix(1.0, 0.35, uPaintedRock) * (1.0 - onScree) * nearGround);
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
  // Sun-bleached streaks in the grass, and patches worn down to pale earth
  // whose edges break up into the turf.
  col = mix(col, uGrassLight * vec3(1.1, 1.05, 0.8), smoothstep(0.55, 0.8, dioFbm(p * vec2(1.6, 0.9) + 57.0)) * 0.35);
  float bare = smoothstep(0.56, 0.7, dioFbm(p * 0.4 + 31.0) + (dioFbm(p * 3.1 + 8.0) - 0.5) * 0.16);
  // A town stands on ground its people have worn bare, and shades the
  // ground at its own feet.
  float contact = 0.0;
  for (int i = 0; i < 4; i += 1) {
    vec3 worn = uWorn[i];
    if (worn.z > 0.0) contact = max(contact, 1.0 - smoothstep(worn.z * 0.2, worn.z * 0.5, length(p - worn.xy)));
    if (worn.z > 0.0) bare = max(bare, 1.0 - smoothstep(worn.z * 0.5, worn.z, length(p - worn.xy) + (dioFbm(p * 3.1 + 8.0) - 0.5) * 0.7));
  }
  // Mottle at two finer sizes, so the grass is not one smooth gradient.
  col *= 0.9 + 0.2 * smoothstep(0.35, 0.65, dioFbm(p * 2.3 + 41.0));
  col = mix(col, uGrassDark * 0.8, smoothstep(0.6, 0.78, dioFbm(p * 6.5 + 77.0)) * 0.3);
  // Toward the reference's olive: a third of the green's saturation taken out.
  col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, 0.68) * vec3(1.04, 1.0, 0.9);
  // Bare earth breaks into the turf in ragged tufts, not an airbrushed fade.
  bare = smoothstep(0.35, 0.65, bare + (dioFbm(p * 9.0 + 19.0) - 0.5) * 0.5 * bare * (1.0 - bare) * 4.0);
  col = mix(col, uEarth * (0.92 + 0.16 * dioNoise(p * 14.0)), bare * 0.78);
  col = mix(col, uForestFloor, smoothstep(0.25, 0.8, vDioSurface.z) * 0.7);
  // Scanned turf, at two sizes so the tiling does not show, as a detail
  // layer over the painted colour: blades, leaf litter and worn spots.
  vec3 turf = mix(texture2D(uGrassDiff, p * 1.1).rgb, texture2D(uGrassDiff, p * 0.31 + 0.4).rgb, 0.45) / vec3(0.31, 0.23, 0.1);
  turf = mix(vec3(dot(turf, vec3(0.3, 0.5, 0.2))), turf, 0.3);
  // Painted style: the scanned turf is only a faint texture under the painted colour.
  col *= mix(vec3(1.0), turf, mix(0.7, 0.22, uPaintedRock)) * (0.94 + 0.14 * fine);
  // Grass gives way to sand along a ragged edge, in tufts.
  float sandW = max(smoothstep(0.2, 0.42, vDioSurface.x + (dioFbm(p * 2.6 + 5.0) - 0.5) * 0.3 + (dioNoise(p * 11.0) - 0.5) * 0.08), 1.0 - smoothstep(0.03, 0.12, h));
  vec3 beach = mix(texture2D(uBeachDiff, p * 0.7).rgb, texture2D(uBeachDiff, p * 0.19 + 0.3).rgb, 0.4) / vec3(0.283, 0.238, 0.195);
  // Dry sand in low wind-blown dunes; a broad darker wet band where the
  // waves reach.
  float dune = dioFbm(vec2(p.x * 2.2 + p.y * 0.4, p.y * 0.7) + 3.0);
  float wet = 1.0 - smoothstep(-0.02, 0.14, h + (dioNoise(p * 2.0) - 0.5) * 0.03);
  vec3 sandCol = uSand * (0.86 + 0.28 * dune) * mix(vec3(1.0), beach, mix(0.9, 0.35, uPaintedRock));
  sandCol = mix(sandCol, uSandWet * vec3(1.04, 1.03, 1.0) * mix(vec3(1.0), beach, 0.4), wet * 0.3);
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
  vec3 screeCol = rubble * vec3(1.14, 1.04, 0.88) * 2.4;
  // Painted rock (diorama-rock.ts): the gravel is a soft tan wash with a
  // scatter of paler and darker stones, not a photograph of rubble.
  vec3 screePaint = mix(vec3(0.47, 0.4, 0.29), vec3(0.63, 0.55, 0.4), smoothstep(0.3, 0.7, dioFbm(p * 1.1 + 9.0)));
  float stones = dioNoise(p * 9.0);
  screePaint *= 1.0 + 0.16 * smoothstep(0.62, 0.74, stones) - 0.14 * smoothstep(0.38, 0.26, stones);
  screeCol = mix(screeCol, screePaint, uPaintedRock);
  // The gravel thins out into the grass in ragged tongues, not at a line.
  float reach = m + (dioFbm(p * 1.6 + 3.0) - 0.5) * 0.28 + (dioNoise(p * 7.0) - 0.5) * 0.08;
  col = mix(col, screeCol, smoothstep(0.1, 0.34, reach));
  // Ground inside the massif is the talus its rock stands in: plain gravel.
  // (The rock itself is its own mesh; painting rock here as well made the
  // foothills look like a bulging growth on the mountain.)
  // Grass creeps onto the lower, gentler talus in patches.
  float talusGrass = smoothstep(0.5, 0.68, dioFbm(p * 1.1 + 23.0)) * (1.0 - smoothstep(0.12, 0.3, steep)) * (1.0 - smoothstep(0.25, 0.7, cover.b));
  col = mix(col, mix(screeCol, col, talusGrass * 0.8), onMassif);
  // Gravel that erosion laid down: fans at the foot and the floors of gullies.
  float gravel = max(smoothstep(0.12, 0.6, vDioScree), dioMassifInside(muv) * smoothstep(0.1, 0.5, cover.r));
  // Settled gravel fades out with the apron, so no hard-edged plate of it
  // lies on the grass.
  col = mix(col, screeCol, gravel * smoothstep(0.1, 0.34, reach) * (1.0 - smoothstep(0.45, 0.7, steep)) * 0.9);
  // The masks: hollows sit in shade, sharp edges are worn pale, and the
  // lines water ran down are stained dark.
  float hollow = (shape.b - 0.5) * 2.0;
  col *= mix(1.0, 1.0 - 0.4 * clamp(hollow * 1.3, 0.0, 1.0), onMassif);
  col *= 1.0 - 0.6 * vDioSurface.w * smoothstep(0.05, 0.3, m) * (1.0 - onMassif);
  diffuseColor.rgb = col * (1.0 - 0.3 * contact) * dioCloudShade(p);
}`
      );
  };
  material.addEventListener("dispose", () => {
    shapeTexture.dispose();
    coverTexture.dispose();
    rubbleDiff.dispose();
    for (const scan of scans) scan.dispose();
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

/** Where towns have worn the grass down to earth: x, z and radius, padded to four. */
const wornPatches = (): Vector3[] => {
  const patches = dioramaBuildings()
    .filter((building) => building.kind === "TOWN" || building.kind === "BEACON")
    .slice(0, 4)
    .map((building) => new Vector3(building.x + 0.5, building.z + 0.5, building.kind === "TOWN" ? 1.35 : 0.7));
  while (patches.length < 4) patches.push(new Vector3(0, 0, 0));
  return patches;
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
