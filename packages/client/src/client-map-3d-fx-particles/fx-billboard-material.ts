import { AdditiveBlending, NormalBlending, ShaderMaterial } from "three";

// Soft round camera-facing sprite for instanced particles (fire, sparks,
// smoke). Each instance's matrix carries its centre and radius (uniform
// scale); its colour comes from instanceColor and its opacity from the
// per-instance `aAlpha` attribute, so a whole burst is one draw call.
// The quad is expanded in view space so it always faces the camera.

const VERTEX = /* glsl */ `
attribute float aAlpha;
varying vec2 vUv;
varying float vAlpha;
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
  center.xy += position.xy * 2.0 * radius;
  gl_Position = projectionMatrix * center;
}
`;

const FRAGMENT = /* glsl */ `
uniform float uCore;
varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = dot(p, p);
  if (d >= 1.0) discard;
  float falloff = (1.0 - d) * (1.0 - d);
  // A hot white core for glowing particles; zero for smoke.
  vec3 color = mix(vColor, vec3(1.0), uCore * (1.0 - d) * (1.0 - d) * (1.0 - d));
  gl_FragColor = vec4(color, vAlpha * falloff);
  #include <colorspace_fragment>
}
`;

export type FxBillboardBlend = "additive" | "normal";

export const createFxBillboardMaterial = (blend: FxBillboardBlend): ShaderMaterial =>
  new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uCore: { value: blend === "additive" ? 0.3 : 0 } },
    transparent: true,
    depthWrite: false,
    blending: blend === "additive" ? AdditiveBlending : NormalBlending
  });
