// The muster banner's cloth: a lit, sheened fabric whose every vertex is
// placed by the vertex shader, so it billows in the wind with no per-frame
// CPU work beyond one time uniform.
//
// The cloth hangs from its crossbar. The wind is three travelling waves
// rolling down and across it, their reach growing from nothing at the bar
// (where the cloth is tied) to full at the tail, which also swings out to
// the side on a slow, irregular gust. Normals come from finite differences
// of the same function, so the folds catch the sun and shade properly on
// both faces. The fragment pass paints the gonfalon's livery over the
// owner's colour (per-instance instanceColor): pale side bands with a
// running stitch, a brass hem over a ragged gold fringe, and an outlined
// cog device in the middle.
//
// Per instance, `aBannerWind` = (phase 0..1, speed multiplier): banners
// across the map don't billow in lockstep, and ADVANCE-mode banners whip faster.
//
// Per instance, `aBannerDesign` picks the livery (BANNER_DESIGN_INDEX). It is
// an account cosmetic (docs/gdd.md §8) and may change the embroidery only:
// the cloth's outline, its wind, the owner's colour as the field and the
// ADVANCE cues are the same for every design, and no design covers more of
// the owner's colour than the standard one does. The High-noble standard's
// gilded metalwork is separate geometry (muster-banner-regalia-geometry.ts).
// The waystation standards (2, 3) are muster-banner-waystation-designs.ts.
//
// Per instance, `aBannerCrest` puts the owner's House crest (a free cosmetic)
// in place of the device, the cog or the sun, stitched in the same thread
// with the same dark outline (muster-banner-crest-atlas.ts). 0 keeps the device,
// and so does a crest whose atlas cell has not loaded yet.
import {
  Color,
  DoubleSide,
  MeshDepthMaterial,
  MeshPhysicalMaterial,
  RGBADepthPacking,
  type WebGLProgramParametersWithUniforms
} from "three";
import type { MusterFlagDesign } from "../client-cosmetics/client-cosmetics.js";
import { BANNER_CLOTH } from "./muster-banner-geometry.js";
import { bannerCrestGemGlsl } from "./muster-banner-crest-gems.js";
import {
  BANNER_WAYSTATION_DESIGN_FUNCTIONS,
  BANNER_WAYSTATION_DESIGN_PATCH,
  BANNER_WAYSTATION_PAINT_PATCH,
  BANNER_WAYSTATION_THREAD_PATCH
} from "./muster-banner-waystation-designs.js";
import { CREST_ATLAS_COLUMNS, CREST_ATLAS_ROWS, FIRST_GILDED_CREST_INDEX, sharedBannerCrestAtlas } from "./muster-banner-crest-atlas.js";

/**
 * `aBannerDesign` value per muster flag design. 0 is the standard livery and
 * is what a geometry without the attribute (the relic banner) reads.
 */
export const BANNER_DESIGN_INDEX = {
  default: 0,
  "flag-high-noble": 1,
  "flag-aether-circuit": 2,
  "flag-warp-chevron": 3
} as const satisfies Record<MusterFlagDesign, number>;

/** The shader clock wraps every this many seconds, so float precision never degrades. */
const TIME_PERIOD = 3600;

const glslFloat = (value: number): string => value.toFixed(5);

const SHAPE_CONSTANTS = /* glsl */ `
const float BANNER_TOP_Y = ${glslFloat(BANNER_CLOTH.topY)};
const float BANNER_Z = ${glslFloat(BANNER_CLOTH.z)};
const float BANNER_WIDTH = ${glslFloat(BANNER_CLOTH.width)};
const float BANNER_HEIGHT = ${glslFloat(BANNER_CLOTH.height)};
const float BANNER_TAIL = ${glslFloat(BANNER_CLOTH.tail)};
const float BANNER_FRINGE = ${glslFloat(BANNER_CLOTH.fringe)};
const float BANNER_FRINGE_PITCH = 0.008;
float bannerColumnLength(float u) {
  return BANNER_HEIGHT * (1.0 - BANNER_TAIL * abs(2.0 * u - 1.0));
}
`;

const POINT_DECLARATIONS = /* glsl */ `
attribute vec2 aBannerUv;
attribute vec2 aBannerWind;
uniform float uBannerTime;
${SHAPE_CONSTANTS}
float bannerClock() {
  return uBannerTime * aBannerWind.y + aBannerWind.x * 6.2831853;
}
// 0.56..1: a slow, irregular gust.
float bannerGust(float t) {
  return 0.78 + 0.22 * sin(t * 0.61) * sin(t * 0.23 + 1.3);
}
vec3 bannerPoint(vec2 uv, float t, float gust) {
  float u = uv.x;
  float drop = 1.0 - uv.y; // 0 at the crossbar, 1 at the hem
  float x = (u - 0.5) * BANNER_WIDTH;
  float y = BANNER_TOP_Y - drop * bannerColumnLength(u);
  // Tied along the bar, freest at the tail.
  float reach = drop * (0.25 + 0.75 * drop);
  float w1 = sin(drop * 6.5 - t * 3.4 + u * 2.2);
  float w2 = sin(u * 8.0 + drop * 4.5 - t * 5.3 + 1.3);
  float w3 = sin(u * 15.0 - drop * 11.0 - t * 8.7);
  // Billows forward, away from the pole behind it: the bias outweighs the
  // waves' deepest trough, so a fold never swings back through the pole.
  float z = ((w1 * 0.045 + w2 * 0.016 + w3 * 0.005) * gust + 0.07) * reach;
  // The gust lifts the tail out to the side; the cloth spent swinging
  // pulls the hem up a little.
  float swing = reach * (0.028 * gust + 0.014 * sin(t * 1.3 + 0.7));
  x += swing;
  y += abs(swing) * 0.35 + w2 * 0.004 * reach;
  return vec3(x, y, BANNER_Z + z);
}
`;

const NORMAL_DECLARATIONS = /* glsl */ `
vec3 bannerNormal(vec2 uv, float t, float gust) {
  vec2 e = vec2(0.008, 0.0);
  vec3 du = bannerPoint(uv + e.xy, t, gust) - bannerPoint(uv - e.xy, t, gust);
  vec3 dv = bannerPoint(uv + e.yx, t, gust) - bannerPoint(uv - e.yx, t, gust);
  return normalize(cross(du, dv));
}
varying vec2 vBannerUv;
varying float vBannerFold;
attribute float aBannerDesign;
varying float vBannerDesign;
attribute float aBannerCrest;
varying float vBannerCrest;
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
varying vec2 vBannerUv;
varying float vBannerFold;
varying float vBannerDesign;
varying float vBannerCrest;
uniform sampler2D uBannerCrests;
uniform float uBannerTime;
uniform vec3 uBannerTrim;
// How much of this fragment is the High-noble standard's gold thread: it shines as metal.
float gBannerGold = 0.0;
// A gilded crest's aura and glint, in its stone's colour: emitted, so it glows on a dark map.
vec3 gBannerGlow = vec3(0.0);
${bannerCrestGemGlsl()}uniform vec3 uBannerBand;
${SHAPE_CONSTANTS}
// Antialiased 1 inside / 0 outside for a signed distance d (negative inside).
float bannerFill(float d) {
  float aa = max(fwidth(d), 1e-4);
  return 1.0 - smoothstep(-aa, aa, d);
}
${BANNER_WAYSTATION_DESIGN_FUNCTIONS}// Embroidered cog: a toothed ring round a hub. p is in half-widths.
float bannerCog(vec2 p) {
  float r = length(p);
  float teeth = smoothstep(-0.25, 0.25, sin(atan(p.y, p.x) * 8.0));
  float outer = bannerFill(r - (0.46 + 0.1 * teeth));
  float hole = bannerFill(r - 0.27);
  float hub = bannerFill(r - 0.12);
  return clamp(outer - hole + hub, 0.0, 1.0);
}
// High-noble standard: a sun in splendour, twelve rays round a ringed disc.
// p is in half-widths, like the cog.
float bannerSun(vec2 p) {
  float r = length(p);
  float ray = pow(abs(cos(atan(p.y, p.x) * 6.0)), 3.0);
  float rays = bannerFill(r - (0.36 + 0.3 * ray));
  float gap = bannerFill(r - 0.31);
  float ring = bannerFill(r - 0.27);
  float hollow = bannerFill(r - 0.2);
  float disc = bannerFill(r - 0.13);
  return clamp(rays - gap + ring - hollow + disc, 0.0, 1.0);
}
// House crest from the atlas: x = the crest, y = the crest grown for its outline,
// z = 1 once the crest's cell has loaded (0 keeps the device).
// p is in half-widths, centred on the device; the crest fills a square 0.9 across.
vec3 bannerCrest(vec2 p, float crest) {
  vec2 local = p / 0.9 + 0.5;
  float inside = step(0.0, local.x) * step(local.x, 1.0) * step(0.0, local.y) * step(local.y, 1.0);
  // Rounded: the varying can arrive as 12.9999 for 13, which put a crest at
  // the start of an atlas row (Airship, Compass, Phoenix, Eclipse) into the
  // wrong row and column, and the flag showed a speckle of other crests' edges.
  float cell = floor(max(crest - 1.0, 0.0) + 0.5);
  float column = mod(cell, ${CREST_ATLAS_COLUMNS}.0);
  float row = floor(cell / ${CREST_ATLAS_COLUMNS}.0);
  vec2 uv = vec2((column + clamp(local.x, 0.0, 1.0)) / ${CREST_ATLAS_COLUMNS}.0, 1.0 - (row + 1.0 - clamp(local.y, 0.0, 1.0)) / ${CREST_ATLAS_ROWS}.0);
  vec2 centre = vec2((column + 0.5) / ${CREST_ATLAS_COLUMNS}.0, 1.0 - (row + 0.5) / ${CREST_ATLAS_ROWS}.0);
  float loaded = texture2D(uBannerCrests, centre).b;
  return vec3(texture2D(uBannerCrests, uv).rg * inside, loaded);
}
`;

const COLOR_PATCH = /* glsl */ `
#include <color_fragment>
{
  float u = vBannerUv.x;
  float drop = 1.0 - vBannerUv.y;
  float column = bannerColumnLength(u);
  // Distances in tile units from the side edges and from the hem.
  float side = min(u, 1.0 - u) * BANNER_WIDTH;
  float hem = (1.0 - drop) * column;
  // Gold fringe along the hem: strands of slightly ragged length with gaps between.
  float strandAt = u * BANNER_WIDTH / BANNER_FRINGE_PITCH;
  float strandLength = BANNER_FRINGE * (0.72 + 0.28 * fract(sin(floor(strandAt) * 91.7) * 43758.5));
  float fringe = 1.0 - step(strandLength, hem);
  if (fringe > 0.5 && abs(fract(strandAt) - 0.5) > 0.3) discard;
  float band = bannerFill(side - BANNER_WIDTH * 0.15);
  float trim = max(bannerFill(hem - BANNER_FRINGE - 0.012), bannerFill(side - 0.008));
  // Running stitch where the side bands meet the panel.
  float seam = bannerFill(abs(side - BANNER_WIDTH * 0.15) - 0.0025) * step(0.45, fract(drop * column / 0.016));
  vec2 cogP = vec2((u - 0.5) * BANNER_WIDTH, (0.42 - drop) * column) / (BANNER_WIDTH * 0.5);
  vec2 deviceP = cogP;
  float device = bannerCog(cogP / 0.8);
  float outline = clamp(bannerCog(cogP / 0.92) - device, 0.0, 1.0);
  float damask = 0.0;
  // 1 for the High-noble standard only (2 and 3 are the waystation standards).
  float noble = 1.0 - step(0.5, abs(vBannerDesign - 1.0));
  if (noble > 0.5) {
    // High-noble standard. The field stays the owner's colour, woven as a
    // damask of lozenges a shade lighter and darker, inside a doubled gold
    // border, under a gold sun in splendour. Hem and fringe are shared with
    // the standard livery, so the outline is identical; the pale side bands
    // are gone, so more of the owner's colour shows, not less.
    float across = abs(u - 0.5) * BANNER_WIDTH;
    float down = drop * column;
    band = 0.0;
    seam = 0.0;
    float top = bannerFill(down - 0.012);
    float inner = bannerFill(abs(side - 0.02) - 0.0022) + bannerFill(abs(hem - BANNER_FRINGE - 0.026) - 0.0022) + bannerFill(abs(down - 0.024) - 0.0022);
    trim = max(max(bannerFill(hem - BANNER_FRINGE - 0.014), bannerFill(side - 0.011)), max(top, clamp(inner, 0.0, 1.0)));
    vec2 lattice = vec2(across + down, across - down) / 0.05;
    vec2 cell = abs(fract(lattice) - 0.5);
    damask = (smoothstep(0.2, 0.26, max(cell.x, cell.y)) - 0.5) * (1.0 - trim);
    // A scalloped gold pelmet across the head of the cloth.
    float scallop = 0.05 + 0.016 * abs(sin(across * 3.14159 / 0.05));
    trim = max(trim, bannerFill(abs(down - scallop) - 0.003));
    vec2 sunP = vec2(across, down - 0.27) / (BANNER_WIDTH * 0.5);
    deviceP = vec2((u - 0.5) * BANNER_WIDTH, 0.27 - down) / (BANNER_WIDTH * 0.5);
    device = bannerSun(sunP / 0.78);
    outline = clamp(bannerSun(sunP / 0.86) - device, 0.0, 1.0);
  }
${BANNER_WAYSTATION_DESIGN_PATCH}  // Sampled outside any branch so the atlas's mipmaps see smooth derivatives.
  vec3 crestTexel = bannerCrest(deviceP, vBannerCrest);
  // Only a crest whose atlas cell has loaded replaces the device.
  float hasCrest = step(0.5, vBannerCrest) * step(0.5, crestTexel.z);
  device = mix(device, crestTexel.x, hasCrest);
  outline = mix(outline, clamp(crestTexel.y - crestTexel.x, 0.0, 1.0), hasCrest);
  // Folds turned away from the camera sit in their own shade.
  float shade = 0.84 + 0.16 * (vBannerFold * 0.5 + 0.5);
  // On light (yellow, gold) banners the brass thread would vanish: darken it to bronze.
  float clothLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 thread = uBannerTrim * mix(1.0, 0.4, smoothstep(0.3, 0.45, clothLuma));
  diffuseColor.rgb *= 1.0 + 0.16 * damask;
  diffuseColor.rgb = mix(diffuseColor.rgb, uBannerBand, band);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45, outline);
  diffuseColor.rgb = mix(diffuseColor.rgb, thread * 0.7, seam);
  // High-noble standard: a glint runs down the gold thread every few seconds.
  float glint = noble * pow(max(0.0, sin((drop * 1.6 + u * 0.7) * 3.14159 - uBannerTime * 1.1)), 40.0);
  thread = mix(thread, vec3(1.0, 0.96, 0.78), glint * 0.75);
${BANNER_WAYSTATION_THREAD_PATCH}  diffuseColor.rgb = mix(diffuseColor.rgb, thread, max(max(trim, fringe), device * (1.0 - hasCrest)));
  // A gilded relic crest (atlas index from FIRST_GILDED_CREST_INDEX on; the plain waystation crests sit before it) is stitched in bright gold thread, shining as metal,
  // with a glint sweeping across it; any other crest keeps the banner's thread.
  // Half-metal, so it stays bright gold away from the light instead of going olive.
  float gilded = hasCrest * step(${FIRST_GILDED_CREST_INDEX}.0 - 0.5, vBannerCrest);
  float crestGlint = gilded * pow(max(0.0, sin((deviceP.x * 0.8 - deviceP.y * 0.5) * 2.4 - uBannerTime * 1.7)), 24.0);
  // The glint flashes in the crest's stone colour, and an aura of it breathes round the stitching.
  vec3 crestGem = bannerCrestGem(vBannerCrest);
  float crestPulse = 0.5 + 0.5 * sin(uBannerTime * 2.1 + vBannerCrest);
  vec3 crestThread = mix(thread, mix(vec3(1.0, 0.86, 0.42) * 1.15, mix(vec3(1.0, 0.98, 0.86) * 1.3, crestGem * 1.4, 0.5), crestGlint), gilded);
  gBannerGlow = gilded * crestGem * (outline * (0.22 + 0.38 * crestPulse) + device * crestGlint * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, crestThread, device * hasCrest);
  gBannerGold = max(noble * max(max(trim, device), fringe), gilded * device * 0.55);
${BANNER_WAYSTATION_PAINT_PATCH}  diffuseColor.rgb *= shade;
}
`;

const VERTEX_POINT = /* glsl */ `
float bannerT = bannerClock();
float bannerG = bannerGust(bannerT);
vec3 transformed = bannerPoint(aBannerUv, bannerT, bannerG);
`;

export type MusterBannerClothMaterials = {
  readonly cloth: MeshPhysicalMaterial;
  /** Shadow pass, billowing exactly like the visible cloth. */
  readonly depth: MeshDepthMaterial;
  /** Sets the shared wind clock; call once per frame. */
  readonly tick: (nowMs: number) => void;
  readonly dispose: () => void;
};

export const createMusterBannerClothMaterials = (): MusterBannerClothMaterials => {
  const time = { value: 0 };
  const trim = { value: new Color("#d8b066") };
  const band = { value: new Color("#ece3cc") };
  const crests = { value: sharedBannerCrestAtlas().texture };

  const cloth = new MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: 0.8,
    metalness: 0,
    sheen: 1,
    sheenRoughness: 0.5,
    sheenColor: new Color("#8a8a8a"),
    side: DoubleSide
  });
  cloth.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uBannerTime = time;
    shader.uniforms.uBannerTrim = trim;
    shader.uniforms.uBannerBand = band;
    shader.uniforms.uBannerCrests = crests;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${POINT_DECLARATIONS}${NORMAL_DECLARATIONS}`)
      .replace(
        "#include <beginnormal_vertex>",
        `float bannerNT = bannerClock();\nvec3 objectNormal = bannerNormal(aBannerUv, bannerNT, bannerGust(bannerNT));`
      )
      .replace(
        "#include <begin_vertex>",
        `${VERTEX_POINT}\nvBannerUv = aBannerUv;\nvBannerDesign = aBannerDesign;\nvBannerCrest = aBannerCrest;\nfloat bannerDrop = 1.0 - aBannerUv.y;\nvBannerFold = clamp((transformed.z - BANNER_Z - 0.07 * bannerDrop * (0.25 + 0.75 * bannerDrop)) / 0.045, -1.0, 1.0);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_DECLARATIONS}`)
      .replace("#include <color_fragment>", COLOR_PATCH)
      // The High-noble standard's thread and a gilded crest's gold: gBannerGold is 0 everywhere else, which leaves the rest as it was.
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, gBannerGold);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.85, gBannerGold);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += gBannerGlow;");
  };
  cloth.customProgramCacheKey = () => "muster-banner-cloth";

  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  depth.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uBannerTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${POINT_DECLARATIONS}`)
      .replace("#include <begin_vertex>", VERTEX_POINT);
  };
  depth.customProgramCacheKey = () => "muster-banner-cloth-depth";

  return {
    cloth,
    depth,
    tick: (nowMs) => {
      time.value = (nowMs / 1000) % TIME_PERIOD;
    },
    dispose: () => {
      cloth.dispose();
      depth.dispose();
    }
  };
};
