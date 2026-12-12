import { AdditiveBlending, NormalBlending, ShaderMaterial } from "three";
import {
  FX_GLOW_HUE_CORE,
  FX_GLOW_LARGE_RADIUS,
  FX_GLOW_SPARK_RADIUS,
  FX_UNDERLAY_CHROMA_FULL,
  FX_UNDERLAY_CHROMA_MIN,
  FX_UNDERLAY_OPACITY,
  FX_UNDERLAY_SATURATION,
  FX_UNDERLAY_SHADE
} from "../client-fx-physics/fx-glow-contrast.js";

// Soft round camera-facing sprite for instanced particles (fire, sparks,
// smoke). Each instance's matrix carries its centre and radius (uniform
// scale); its colour comes from instanceColor and its opacity from the
// per-instance `aAlpha` attribute, so a whole burst is one draw call.
// The quad is expanded in view space so it always faces the camera.
//
// Glows draw in two passes over the same instances (fx-particle-meshes-3d.ts):
// a normal-blended "underlay" of a darker, saturated shade first, then the
// additive glow, so hues stay readable on bright ground. The maths mirror
// client-fx-physics/fx-glow-contrast.ts, which the 2D canvas uses.

const glsl = (value: number): string => value.toFixed(4);

const VERTEX = /* glsl */ `
attribute float aAlpha;
varying vec2 vUv;
varying float vAlpha;
varying float vRadius;
varying vec3 vColor;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
#ifdef USE_INSTANCING_COLOR
  vColor = instanceColor;
#else
  vColor = vec3(1.0);
#endif
  vec4 center = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float radius = length(instanceMatrix[0].xyz);
  vRadius = radius;
  center.xy += position.xy * 2.0 * radius;
  gl_Position = projectionMatrix * center;
}
`;

const FRAGMENT = /* glsl */ `
uniform float uCore;
varying vec2 vUv;
varying float vAlpha;
varying float vRadius;
varying vec3 vColor;
float fxMax(vec3 c) { return max(c.r, max(c.g, c.b)); }
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = dot(p, p);
  if (d >= 1.0) discard;
  float large = smoothstep(${glsl(FX_GLOW_SPARK_RADIUS)}, ${glsl(FX_GLOW_LARGE_RADIUS)}, vRadius);
#ifdef FX_UNDERLAY
  // Darker, saturated shade of the hue (worked in approximate sRGB like the 2D twin).
  vec3 s = pow(max(vColor, vec3(0.0)), vec3(1.0 / 2.2));
  float m = fxMax(s);
  if (m <= 0.0) discard;
  float chroma = (m - min(s.r, min(s.g, s.b))) / m;
  float weight = smoothstep(${glsl(FX_UNDERLAY_CHROMA_MIN)}, ${glsl(FX_UNDERLAY_CHROMA_FULL)}, chroma) * large;
  if (weight <= 0.0) discard;
  vec3 shade = clamp(1.0 - (1.0 - s / m) * ${glsl(FX_UNDERLAY_SATURATION)}, 0.0, 1.0) * ${glsl(FX_UNDERLAY_SHADE)};
  gl_FragColor = vec4(pow(shade, vec3(2.2)), clamp(vAlpha, 0.0, 1.0) * (1.0 - d) * ${glsl(FX_UNDERLAY_OPACITY)} * weight);
#else
  float falloff = (1.0 - d) * (1.0 - d);
  // A hot core for glowing particles (zero for smoke): white for sparks, a
  // hot version of the hue for large glows so they don't wash out to white.
  vec3 hot = vColor / max(fxMax(vColor), 0.001);
  vec3 core = mix(vec3(1.0), hot, ${glsl(FX_GLOW_HUE_CORE)} * large);
  vec3 color = mix(vColor, core, uCore * (1.0 - d) * (1.0 - d) * (1.0 - d));
  gl_FragColor = vec4(color, vAlpha * falloff);
#endif
  #include <colorspace_fragment>
}
`;

/** additive: glowing particles; underlay: the darker normal-blended pass drawn under them; normal: smoke. */
export type FxBillboardBlend = "additive" | "normal" | "underlay";

export const createFxBillboardMaterial = (blend: FxBillboardBlend): ShaderMaterial =>
  new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines: blend === "underlay" ? { FX_UNDERLAY: "" } : {},
    uniforms: { uCore: { value: blend === "additive" ? 0.3 : 0 } },
    transparent: true,
    depthWrite: false,
    blending: blend === "additive" ? AdditiveBlending : NormalBlending
  });
