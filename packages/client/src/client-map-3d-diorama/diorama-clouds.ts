import type { Material } from "three";

// Drifting cloud shadows for the Diorama slice (owner request, 2026-12-14).
// Large soft patches darken and cool the ground, water and trees. They are a
// shading term on those materials, never a light, so the ownership overlay
// (drawn unlit on top) keeps full brightness inside a shadow.

export type DioramaCloudUniforms = { readonly uCloudTime: { value: number } };

export const createDioramaCloudUniforms = (): DioramaCloudUniforms => ({ uCloudTime: { value: 0 } });

/** Needs DIORAMA_GLSL_NOISE. Returns an rgb multiplier for a world xz position. */
export const DIORAMA_GLSL_CLOUDS = /* glsl */ `
uniform float uCloudTime;
vec3 dioCloudShade(vec2 p) {
  vec2 q = p * 0.085 + vec2(uCloudTime * 0.012, uCloudTime * 0.005);
  float cover = dioFbm(q) * 0.7 + dioNoise(q * 0.45 + 40.0) * 0.3;
  float shadow = smoothstep(0.52, 0.64, cover);
  return mix(vec3(1.0), vec3(0.56, 0.63, 0.75), shadow);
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
