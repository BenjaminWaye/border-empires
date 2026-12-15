import type { Material } from "three";
import { dioramaLayout } from "./diorama-slice-map.js";

// Drifting cloud shadows for the Diorama slice (owner request, 2026-12-14).
// Large soft patches darken and cool the ground, water and trees. They are a
// shading term on those materials, never a light, so the ownership overlay
// (drawn unlit on top) keeps full brightness inside a shadow.

export type DioramaCloudUniforms = { readonly uCloudTime: { value: number }; readonly uCloudBank: { value: number } };

export const createDioramaCloudUniforms = (): DioramaCloudUniforms => ({ uCloudTime: { value: 0 }, uCloudBank: { value: dioramaLayout() === "coast" ? 1 : 0 } });

/** Needs DIORAMA_GLSL_NOISE. Returns an rgb multiplier for a world xz position. */
export const DIORAMA_GLSL_CLOUDS = /* glsl */ `
uniform float uCloudTime;
uniform float uCloudBank;
// Ground under the cloud bank lies in its shade, deepening from the misty
// edge inward. Mirrors dioramaUnexploredDepth in diorama-slice-map.ts.
float dioBankShade(vec2 p) {
  float wander = sin(p.x * 0.9 + p.y * 0.4) * 0.45 + sin(p.y * 1.3 - p.x * 0.35 + 2.0) * 0.35;
  float depth = max(min(p.x - 8.6, 2.1 - p.y), -3.6 - p.y) + wander;
  return smoothstep(-1.1, 1.2, depth + (dioFbm(p * 1.3 + 17.0) - 0.5) * 0.8) * uCloudBank;
}
vec3 dioCloudShade(vec2 p) {
  vec2 q = p * 0.085 + vec2(uCloudTime * 0.012, uCloudTime * 0.005);
  float cover = dioFbm(q) * 0.7 + dioNoise(q * 0.45 + 40.0) * 0.3;
  float shadow = smoothstep(0.52, 0.64, cover);
  return mix(vec3(1.0), vec3(0.56, 0.63, 0.75), shadow) * mix(vec3(1.0), vec3(0.5, 0.57, 0.7), dioBankShade(p));
}
`;

/** Makes a standard three.js material (instanced or not) darken under cloud shadows. */
export const applyDioramaCloudShade = (material: Material, clouds: DioramaCloudUniforms, noiseGlsl: string): void => {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clouds);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vDioCloudXZ;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
#ifdef USE_INSTANCING
  vDioCloudXZ = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;
#else
  vDioCloudXZ = (modelMatrix * vec4(position, 1.0)).xz;
#endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vDioCloudXZ;\n${noiseGlsl}\n${DIORAMA_GLSL_CLOUDS}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= dioCloudShade(vDioCloudXZ);");
  };
};
