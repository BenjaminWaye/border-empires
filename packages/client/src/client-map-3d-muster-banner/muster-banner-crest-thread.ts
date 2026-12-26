// The thread a House crest is stitched in on the muster banner's cloth
// (muster-banner-cloth-material.ts), and the outline round it. The outline is
// one near-black whatever the House colour, so the thread always has a dark
// edge between it and the cloth: the older brass thread, darkened to bronze on
// light cloth inside an outline of darkened cloth, all but vanished on a
// yellow House. A Prism crest's thread shimmers through the foil's colours
// (client-house-crest-prism.ts).

export type Rgb = readonly [number, number, number];

/** The outline round every crest's stitching, linear 0..1. */
export const BANNER_CREST_OUTLINE: Rgb = [0.05, 0.045, 0.04];
/** The pale thread of a free or waystation crest, linear 0..1. */
export const BANNER_CREST_THREAD: Rgb = [0.95, 0.92, 0.84];
/** The prism thread's colours, in turn: aether cyan, violet, gold. */
export const BANNER_PRISM_THREAD: readonly [Rgb, Rgb, Rgb] = [[0.5, 0.9, 1.0], [0.71, 0.55, 1.0], [1.0, 0.82, 0.48]];

const vec3 = ([r, g, b]: Rgb): string => `vec3(${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)})`;

/** GLSL: the outline and thread constants, and `vec3 bannerPrism(float f)`, the prism thread along a running phase. */
export const BANNER_CREST_STITCH_GLSL = `const vec3 BANNER_CREST_OUTLINE = ${vec3(BANNER_CREST_OUTLINE)};
const vec3 BANNER_CREST_THREAD = ${vec3(BANNER_CREST_THREAD)};
vec3 bannerPrism(float f) {
  float k = fract(f) * 3.0;
  vec3 a = ${vec3(BANNER_PRISM_THREAD[0])};
  vec3 b = ${vec3(BANNER_PRISM_THREAD[1])};
  vec3 c = ${vec3(BANNER_PRISM_THREAD[2])};
  return k < 1.0 ? mix(a, b, k) : k < 2.0 ? mix(b, c, k - 1.0) : mix(c, a, k - 2.0);
}
`;
