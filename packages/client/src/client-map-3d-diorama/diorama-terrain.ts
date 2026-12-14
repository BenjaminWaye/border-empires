// The Diorama slice ground: one continuous sculpted mesh with no tile steps.
// Colour comes from what the surface is doing, not from tiles: grass with
// lighter and darker patches and bare earth, sand near sea level, rock where
// the massif is steep, scree at its foot.

import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial } from "three";
import { DIORAMA_GLSL_CLOUDS, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { dioramaHeightAt, dioramaSurfaceAt } from "./diorama-height.js";

export type DioramaBounds = { readonly minX: number; readonly minZ: number; readonly maxX: number; readonly maxZ: number };

export type DioramaTerrain = { readonly mesh: Mesh; readonly dispose: () => void };

const PALETTE = {
  grassLight: "#7fa64d",
  grassDark: "#5b8a41",
  forestFloor: "#3f6a33",
  earth: "#b89b66",
  sand: "#e2cb8c",
  sandWet: "#c4ab74",
  rock: "#b3a591",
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

const buildGeometry = (bounds: DioramaBounds, subdivisions: number, drop: number): BufferGeometry => {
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
      positions[v * 3 + 1] = s.height - drop;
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

const createMaterial = (clouds: DioramaCloudUniforms, drop: number): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clouds, {
      uDrop: { value: drop },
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
uniform vec3 uGrassLight; uniform vec3 uGrassDark; uniform vec3 uForestFloor; uniform vec3 uEarth;
uniform vec3 uSand; uniform vec3 uSandWet; uniform vec3 uRock; uniform vec3 uRockDark; uniform vec3 uScree;
${DIORAMA_GLSL_NOISE}
${DIORAMA_GLSL_CLOUDS}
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
  float rockAmount = smoothstep(0.1, 0.3, vDioSurface.y);
  if (rockAmount > 0.0) {
    // The pattern is stretched down the face, so it reads as cracks and ribs
    // of rock and not as dimples.
    vec2 fall = normalize(vDioNormal.xz + vec2(0.0001));
    vec2 side = vec2(-fall.y, fall.x);
    vec2 rp = vDioPos.xz;
    float e = 0.02;
    float c0 = dioRockRelief(vec2(dot(rp, side), dot(rp, fall) * 0.22));
    float cx = dioRockRelief(vec2(dot(rp + vec2(e, 0.0), side), dot(rp + vec2(e, 0.0), fall) * 0.22));
    float cz = dioRockRelief(vec2(dot(rp + vec2(0.0, e), side), dot(rp + vec2(0.0, e), fall) * 0.22));
    vec2 grad = vec2(cx - c0, cz - c0) / e;
    float fade = 1.0 - smoothstep(18.0, 45.0, length(vViewPosition));
    vec3 tilt = vec3(-grad.x, 0.0, -grad.y) * 0.085 * rockAmount * fade;
    // Rock breaks into planes: lean the normal toward the true face normal so
    // crags are crisp, then add the fine relief.
    vec3 faceNormal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    normal = normalize(mix(normal, faceNormal, 0.7 * rockAmount));
    normal = normalize(normal + (viewMatrix * vec4(tilt, 0.0)).xyz);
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
  // Scree and gravel at the foot and on gentle rock; bare rock where steep.
  vec3 screeCol = uScree * (0.84 + 0.2 * fine + 0.12 * dioNoise(p * 30.0));
  col = mix(col, screeCol, smoothstep(0.04, 0.26, m) * (0.55 + 0.45 * smoothstep(0.35, 0.6, dioFbm(p * 0.9 + 3.0))));
  float warm = dioFbm(p * 0.35 + 5.0);
  // Fluting: dark seams that run down the face, the way water cuts rock.
  vec2 downhill = normalize(vDioNormal.xz + vec2(0.0001));
  float acrossFace = dot(p, vec2(-downhill.y, downhill.x));
  float flute = dioNoise(vec2(acrossFace * 6.0, dot(p, downhill) * 0.22));
  float seams = smoothstep(0.6, 0.95, 1.0 - abs(flute * 2.0 - 1.0)) * smoothstep(0.2, 0.5, slope);
  float grit = dioNoise(p * 38.0 + h * 21.0);
  vec3 rockCol = mix(uRockDark, uRock, 0.42 + 0.3 * fine + 0.18 * warm + 0.14 * grit);
  rockCol = mix(rockCol, uRockDark * 0.85, seams * 0.28);
  rockCol = mix(rockCol, rockCol * vec3(1.07, 0.99, 0.9), warm);
  // Cliffs are darker than the slopes below them.
  rockCol *= mix(1.05, 0.8, smoothstep(0.3, 0.75, slope));
  float rockW = smoothstep(0.1, 0.3, m) * smoothstep(0.14, 0.4, slope + fine * 0.1);
  col = mix(col, rockCol, rockW);
  // Gravel that erosion laid down: fans at the foot and the floors of gullies.
  col = mix(col, screeCol, smoothstep(0.12, 0.6, vDioScree) * (1.0 - smoothstep(0.45, 0.7, slope)) * 0.9);
  // Thin grass holds on to gentle shoulders and ledges.
  float ledge = smoothstep(0.4, 0.8, m) * (1.0 - smoothstep(0.06, 0.2, slope)) * smoothstep(0.42, 0.62, dioFbm(p * 1.4 + 13.0));
  col = mix(col, mix(uGrassDark, uGrassLight, fine) * 0.9, ledge * 0.85);
  // Hollows and gullies sit in soft shade.
  col *= 1.0 - 0.72 * vDioSurface.w * smoothstep(0.05, 0.3, m);
  diffuseColor.rgb = col * dioCloudShade(p);
}`
      );
  };
  return material;
};

export type DioramaTerrainOptions = {
  /** Mesh cells per tile. */
  readonly subdivisions?: number;
  /** Lowers the whole mesh; used by the coarse surround so it sits under the fine mesh. */
  readonly drop?: number;
};

export const createDioramaTerrain = (bounds: DioramaBounds, clouds: DioramaCloudUniforms, options: DioramaTerrainOptions = {}): DioramaTerrain => {
  const geometry = buildGeometry(bounds, options.subdivisions ?? 12, options.drop ?? 0);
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
