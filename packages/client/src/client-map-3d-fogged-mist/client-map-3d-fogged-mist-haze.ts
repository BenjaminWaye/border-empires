import type { IUniform, Material, Object3D, Texture, WebGLProgramParametersWithUniforms, WebGLRenderer } from "three";
import { unexploredStormClipKindOf } from "../client-map-3d-unexplored-storm/client-map-3d-unexplored-storm-clip.js";
import { FOGGED_MIST_SHADE_GLSL } from "./client-map-3d-fogged-mist-shader.js";
import { stormNoiseUniform } from "../client-map-3d-storm-noise-texture/client-map-3d-storm-noise-texture.js";

// The fogged mist (client-map-3d-fogged-mist.ts) is a flat sheet level with
// the land, so on its own it only hazes what lies under it: trees, palms,
// peaks and hill tops rise out of it untouched and read as drawn on top of
// the fog. So every natural-terrain material (the ones flagged for the
// unexplored storm's clip, markUnexploredStormClip) gets the same mist
// blended into its fragments above the sheet -- the colour and opacity the
// sheet itself draws at that spot (foggedMistShade), mixed in after lighting
// and scene fog just as the sheet's normal blend would. Below the sheet the sheet already
// covers them, so nothing is hazed twice. Tiles in sight are never touched.
// Buildings remembered on fogged tiles (client-map-3d-remembered-buildings.ts)
// get it too: every material wired to the shared building environment map.

export type FoggedMistHazeUniforms = {
  readonly uFogMistMask: IUniform;
  readonly uFogMistMaskMin: IUniform;
  readonly uFogMistMaskSize: IUniform;
  readonly uFogMistOrigin: IUniform;
  readonly uFogMistTime: IUniform;
  readonly uFogMistHaze: IUniform;
  readonly uFogMistLight: IUniform;
  readonly uFogMistMinOpacity: IUniform;
  readonly uFogMistMaxOpacity: IUniform;
  /** World y of the mist sheet (FOGGED_MIST_Y). */
  readonly uFogMistPlaneY: IUniform;
  /** 1 while the sheet is drawn, 0 while it's hidden (nothing remembered in the window). */
  readonly uFogMistOn: IUniform;
};

const VERTEX_DECL = "varying vec3 vFogMistScene;";

// Scene position, instance transform included (trees, peaks are instanced).
const VERTEX_POSITION = `
{
  vec4 fogMistLocal = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  fogMistLocal = instanceMatrix * fogMistLocal;
  #endif
  vFogMistScene = (modelMatrix * fogMistLocal).xyz;
}
`;

const FRAGMENT_DECL = `
varying vec3 vFogMistScene;
uniform sampler2D uFogMistMask;
uniform vec2 uFogMistMaskMin;
uniform vec2 uFogMistMaskSize;
uniform vec2 uFogMistOrigin;
uniform float uFogMistTime;
uniform vec3 uFogMistHaze;
uniform vec3 uFogMistLight;
uniform float uFogMistMinOpacity;
uniform float uFogMistMaxOpacity;
uniform float uFogMistPlaneY;
uniform float uFogMistOn;
${FOGGED_MIST_SHADE_GLSL}`;

// After fog_fragment: the ground under the sheet is lit, converted and
// scene-fogged before the (unfogged) sheet blends over it, so features get
// the same order. Tiles in sight are skipped on one texel read (the mist
// never covers them), so the edge maths only runs on remembered and
// unexplored land. Gated per fragment, so the edge's fwidth is only
// unreliable on quads straddling a gate, where it is clamped anyway.
// `groundLift`: how far the material is drawn above the ground it covers. The
// gate is on the ground's height, not the fragment's: the sheet is depth-tested
// against the ground (overlays don't write depth), so it already covers an
// overlay whose ground lies below it. Gated on its own height instead, an
// overlay lifted over a hill dome was hazed twice in a thin ring where the
// dome crosses the sheet -- a pale outline round every remembered hill.
// The ground an overlay covers is the surface the camera sees through the
// overlay's pixel -- which the sheet is depth-tested against -- not the point
// straight below it: viewed at an angle, those differ by the lift times the
// view's slant, and a vertical gate disagreed with the sheet in a band all
// round every hill's crossing (an emboss-like outline, pale one side, dark
// the other). Each overlay triangle is its ground triangle raised by
// `groundLift` (same tessellation: client-map-3d-ownership-overlay.ts), so
// following the view ray down to that triangle's parallel plane lands on the
// covered ground -- to within the dome's curvature over the short hop.
// A fragment seen from below its plane (a double-sided drape's back face just
// past a hill's silhouette) covers no ground of its own: the pixel shows far
// ground, which the sheet already hazes, so it gates as under the sheet. So
// does a near edge-on fragment, whose hop is unbounded. Derivatives first:
// they're undefined inside the gate.
const groundYAtPixel = (groundLift: number): string => `
vec3 fogMistNormal = cross(dFdx(vFogMistScene), dFdy(vFogMistScene));
fogMistNormal *= sign(fogMistNormal.y);
vec3 fogMistRay = vFogMistScene - cameraPosition;
float fogMistRayDotN = dot(fogMistRay, fogMistNormal);
float fogMistGroundY = -1e6;
if (fogMistRayDotN < -1e-3 * length(fogMistRay) * length(fogMistNormal)) fogMistGroundY = vFogMistScene.y - ${groundLift.toFixed(4)} * fogMistNormal.y / fogMistRayDotN * fogMistRay.y;
`;

// `otherwise`: what a fragment the haze doesn't reach does (default: nothing).
const hazeBlend = (blend: string, groundLift = 0, otherwise = ""): string => `${groundLift > 0 ? groundYAtPixel(groundLift) : ""}
if (uFogMistOn > 0.5 && ${groundLift > 0 ? "fogMistGroundY" : "vFogMistScene.y"} > uFogMistPlaneY && texture2D(uFogMistMask, (floor(vFogMistScene.xz) + 0.5 - uFogMistMaskMin) / uFogMistMaskSize).r > 0.002) {
  vec4 fogMist = foggedMistShade(uFogMistMask, uFogMistMaskMin, uFogMistMaskSize, vFogMistScene.xz, vFogMistScene.xz + uFogMistOrigin, uFogMistTime, uFogMistHaze, uFogMistLight, uFogMistMinOpacity, uFogMistMaxOpacity);
  ${blend}
}${otherwise ? ` else {\n  ${otherwise}\n}` : ""}
`;

const BLEND_NORMAL = "gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(fogMist.rgb, 1.0)).rgb, fogMist.a);";
export const FOGGED_MIST_HAZE_FRAGMENT_BLEND = hazeBlend(BLEND_NORMAL);

// A multiply-blend overlay (the fog's last-known-owner tint) can't be mixed
// toward the mist's colour, since its output scales what lies under it; it
// eases to white (no effect) as the mist thickens instead. Only close: over
// a hazed dome (D' = mix(D, M, a)) that gives D' * mix(T, 1, a), darker than
// the sheet's mix(D * T, M, a) by M * a * (1 - a) * (1 - T). Fine on flat
// ground, which stays under the sheet; hill drapes use "multiplyMist".
const BLEND_MULTIPLY = "gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), fogMist.a);";
export const FOGGED_MIST_HAZE_FRAGMENT_MULTIPLY = hazeBlend(BLEND_MULTIPLY);

// The exact form, as an additive pass drawn right after the multiply tint on
// the same geometry (client-map-3d-fog-overlays.ts), with the tint's own
// colour T and opacity A. three's MultiplyBlending (premultiplied source,
// DST_COLOR / ONE_MINUS_SRC_ALPHA) scales what's under the tint by
// S = 1 - A + A * T. The tint itself is left unhazed, so over a hazed dome
// (D' = mix(D, M, a)) it gives D' * S; adding M * a * (1 - S) =
// M * a * A * (1 - T) makes that D * S * (1 - a) + M * a = mix(D * S, M, a)
// -- exactly what the sheet draws over the tinted ground below it, so a
// remembered hill rising through the sheet doesn't show as a patch with a
// hard outline. Below the sheet it adds nothing (a zero, not a discard, which
// costs tile-based mobile GPUs their early depth): the sheet hazes the tint there.
const BLEND_MULTIPLY_MIST = "gl_FragColor = vec4(linearToOutputTexel(vec4(fogMist.rgb, 1.0)).rgb * fogMist.a * gl_FragColor.a * (vec3(1.0) - gl_FragColor.rgb), 1.0);";

/**
 * How a patched material's fragments take the mist: "normal" mixes in its
 * colour (opaque features, and normal-blend overlays, whose alpha is kept so
 * the haze lands exactly as the sheet's would over them), "multiply" fades a
 * multiply-blend overlay out under it, "multiplyMist" is the additive pass
 * that hazes a multiply tint exactly (see BLEND_MULTIPLY_MIST).
 */
export type FoggedMistHazeMode = "normal" | "multiply" | "multiplyMist";

const injectAfter = (source: string, include: string, code: string): string => {
  if (!source.includes(include)) throw new Error(`fogged mist haze: shader has no ${include}`);
  return source.replace(include, `${include}\n${code}`);
};

/** The fragment code applyFoggedMistHaze splices in for `mode` at `groundLift`. */
export const foggedMistHazeFragment = (mode: FoggedMistHazeMode, groundLift = 0): string =>
  mode === "multiplyMist"
    ? hazeBlend(BLEND_MULTIPLY_MIST, groundLift, "gl_FragColor = vec4(0.0);")
    : hazeBlend(mode === "multiply" ? BLEND_MULTIPLY : BLEND_NORMAL, groundLift);

/**
 * Patches one material (keeping any onBeforeCompile it already has).
 * `groundLift`: how far it is drawn above the ground (overlays), see hazeBlend.
 */
export const applyFoggedMistHaze = (material: Material, uniforms: FoggedMistHazeUniforms, mode: FoggedMistHazeMode = "normal", groundLift = 0): void => {
  const previousOnBeforeCompile = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void => {
    previousOnBeforeCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.uniforms.uStormNoise = stormNoiseUniform();
    shader.vertexShader = injectAfter(shader.vertexShader, "#include <common>", VERTEX_DECL);
    shader.vertexShader = injectAfter(shader.vertexShader, "#include <project_vertex>", VERTEX_POSITION);
    shader.fragmentShader = injectAfter(shader.fragmentShader, "#include <common>", FRAGMENT_DECL);
    shader.fragmentShader = injectAfter(shader.fragmentShader, "#include <fog_fragment>", foggedMistHazeFragment(mode, groundLift));
  };
  material.customProgramCacheKey = (): string => `${previousCacheKey.call(material)}|foggedMistHaze:${mode}:${groundLift}`;
  material.needsUpdate = true;
};

/** Natural terrain (storm-clip flagged) and building materials (wired to the building environment map). */
export const takesFoggedMistHaze = (material: Material, buildingEnvMap: Texture | undefined): boolean =>
  Boolean(unexploredStormClipKindOf(material)) || (buildingEnvMap !== undefined && "envMap" in material && material.envMap === buildingEnvMap);

/**
 * Patches every hazed material (takesFoggedMistHaze) in the scene not patched yet.
 * Cheap to call on each terrain rebuild: layers create their materials once,
 * so after the first pass this is just a scene walk.
 */
export const applyFoggedMistHazeToScene = (root: Object3D, uniforms: FoggedMistHazeUniforms, patched: WeakSet<Material>, buildingEnvMap?: Texture): void => {
  root.traverse((object) => {
    const material = (object as Object3D & { material?: Material | Material[] }).material;
    if (!material) return;
    for (const entry of Array.isArray(material) ? material : [material]) {
      if (patched.has(entry) || !takesFoggedMistHaze(entry, buildingEnvMap)) continue;
      patched.add(entry);
      applyFoggedMistHaze(entry, uniforms);
    }
  });
};
