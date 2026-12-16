import type { MeshBasicMaterial } from "three";
import {
  frontierHatchGlsl,
  frontierHatchMeanOpacity,
  frontierHatchOrigin,
  frontierHatchPixelRatio,
  type FrontierHatch
} from "../client-frontier-hatch-pattern/client-frontier-hatch-pattern.js";

// Optional frontier look for the 3D ownership overlay: the shared dash
// pattern (client-frontier-hatch-pattern.ts) over a faint wash instead of
// one flat translucent tint, so frontier stays recognisable from a single
// tile even when the settled interior is fainter than frontier. The shader
// reads the density ladder off screen derivatives per pixel and crossfades
// near each step, so the far end of a tilted view gets sparser dashes too.

export {
  bindFrontierHatchSceneOrigin,
  DEFAULT_FRONTIER_HATCH,
  frontierHatchPixelRatio,
  type FrontierHatch
} from "../client-frontier-hatch-pattern/client-frontier-hatch-pattern.js";

const glsl = (value: number): string => value.toFixed(4);

export const attachFrontierHatch = (material: MeshBasicMaterial, hatch: FrontierHatch): void => {
  const average = frontierHatchMeanOpacity(hatch);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFrontierHatchPixelRatio = frontierHatchPixelRatio;
    shader.uniforms.uFrontierHatchOrigin = frontierHatchOrigin;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
uniform vec2 uFrontierHatchOrigin;
varying vec2 vHatchPos;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
vHatchPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xz + uFrontierHatchOrigin;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec2 vHatchPos;
${frontierHatchGlsl(hatch)}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
{
  float level = frontierHatchLevel( vHatchPos );
  float lo = exp2( floor( level ) );
  float stripe = mix( frontierHatchPattern( vHatchPos, lo ), frontierHatchPattern( vHatchPos, lo * 2.0 ), frontierHatchBlend( level ) );
  float striped = mix( ${glsl(hatch.gapOpacity)}, ${glsl(hatch.stripeOpacity)}, stripe );
  diffuseColor.a = ( diffuseColor.a / opacity ) * mix( striped, ${glsl(average)}, frontierHatchSubPixel( vHatchPos, lo ) );
}`);
  };
  material.customProgramCacheKey = () => `frontier-hatch:${JSON.stringify(hatch)}`;
};
