// The Diorama slice ground: one continuous sculpted mesh with no tile steps.
// Colour comes from what the surface is doing, not from tiles: grass with
// lighter and darker patches and bare earth, sand near sea level, rock where
// the massif is steep, scree at its foot.

import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial } from "three";
import { DIORAMA_GLSL_CLOUDS, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { dioramaSurfaceAt } from "./diorama-height.js";

export type DioramaBounds = { readonly minX: number; readonly minZ: number; readonly maxX: number; readonly maxZ: number };

export type DioramaTerrain = { readonly mesh: Mesh; readonly dispose: () => void };

const PALETTE = {
  grassLight: "#7fa64d",
  grassDark: "#5b8a41",
  forestFloor: "#3f6a33",
  earth: "#b89b66",
  sand: "#e2cb8c",
  sandWet: "#c4ab74",
  rock: "#b5a994",
  rockDark: "#6f665a",
  scree: "#b9ae98"
} as const;

const uniformColor = (hex: string): { value: Color } => ({ value: new Color(hex) });

const buildGeometry = (bounds: DioramaBounds, subdivisions: number): BufferGeometry => {
  const cols = Math.round((bounds.maxX - bounds.minX) * subdivisions);
  const rows = Math.round((bounds.maxZ - bounds.minZ) * subdivisions);
  const vertexCount = (cols + 1) * (rows + 1);
  const positions = new Float32Array(vertexCount * 3);
  const surface = new Float32Array(vertexCount * 3);
  let v = 0;
  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c <= cols; c += 1) {
      const x = bounds.minX + c / subdivisions;
      const z = bounds.minZ + r / subdivisions;
      const s = dioramaSurfaceAt(x, z);
      positions[v * 3] = x;
      positions[v * 3 + 1] = s.height;
      positions[v * 3 + 2] = z;
      surface[v * 3] = s.sand;
      surface[v * 3 + 1] = s.mountain;
      surface[v * 3 + 2] = s.forest;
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
  geometry.setAttribute("aSurface", new BufferAttribute(surface, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  return geometry;
};

const createMaterial = (clouds: DioramaCloudUniforms): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clouds, {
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
      .replace("#include <common>", "#include <common>\nattribute vec3 aSurface;\nvarying vec3 vDioPos;\nvarying vec3 vDioNormal;\nvarying vec3 vDioSurface;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDioPos = position;\nvDioNormal = normal;\nvDioSurface = aSurface;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vDioPos;
varying vec3 vDioNormal;
varying vec3 vDioSurface;
uniform vec3 uGrassLight; uniform vec3 uGrassDark; uniform vec3 uForestFloor; uniform vec3 uEarth;
uniform vec3 uSand; uniform vec3 uSandWet; uniform vec3 uRock; uniform vec3 uRockDark; uniform vec3 uScree;
${DIORAMA_GLSL_NOISE}
${DIORAMA_GLSL_CLOUDS}`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 p = vDioPos.xz;
  float h = vDioPos.y;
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
  float screeW = smoothstep(0.08, 0.4, m);
  col = mix(col, uScree * (0.85 + 0.3 * fine), screeW * 0.85);
  // Rock: lit faces pale, cracks and gullies dark, faint layering.
  float cracks = 1.0 - abs(dioNoise(p * 3.1 + h * 1.7) * 2.0 - 1.0);
  float fineCracks = 1.0 - abs(dioNoise(p * 9.0 + h * 4.0) * 2.0 - 1.0);
  float cavity = smoothstep(0.72, 0.98, cracks) * 0.55 + smoothstep(0.8, 1.0, fineCracks) * 0.3;
  float strata = 0.5 + 0.5 * sin(h * 11.0 + dioNoise(p * 1.5) * 5.0);
  vec3 rockCol = mix(uRock, uRockDark, clamp(cavity + 0.18 * strata + 0.25 * (1.0 - fine), 0.0, 1.0));
  float rockW = smoothstep(0.15, 0.45, m) * smoothstep(0.08, 0.3, slope + fine * 0.12);
  col = mix(col, rockCol, rockW);
  diffuseColor.rgb = col * dioCloudShade(p);
}`
      );
  };
  return material;
};

export const createDioramaTerrain = (bounds: DioramaBounds, clouds: DioramaCloudUniforms, subdivisions = 10): DioramaTerrain => {
  const geometry = buildGeometry(bounds, subdivisions);
  const material = createMaterial(clouds);
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.name = "diorama-terrain";
  return {
    mesh,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    }
  };
};
