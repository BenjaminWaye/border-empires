import type { Rgb } from "./fx-particle-sim.js";

// Keeps glowing effects coloured on bright map ground. Additive glows (soft
// billboards, ground rings and flashes) add their colour to whatever is
// underneath, so over green grass or snow a violet ring sums to pale lilac
// and cyan to mint/white. Both renderers fix this the same way: before the
// additive pass they draw a darker, saturated "underlay" of the same hue with
// normal blending, which replaces part of the ground with the effect's own
// shade, then add the glow on top. Hue survives on any ground; on dark ground
// (night, sea) the underlay is barely darker than what it covers.
//
// Neutral colours (white sparks, grey dust) get no underlay: there is no hue
// to protect and a grey halo would only look dirty. Large glows also use a
// hot version of their hue for their core instead of pure white; small sparks
// keep a white-hot core.
//
// The true-3D billboard shader (client-map-3d-fx-particles/fx-billboard-material.ts)
// mirrors these maths in GLSL from the same constants.

/** Peak opacity of the underlay relative to the glow's own opacity. */
export const FX_UNDERLAY_OPACITY = 0.8;
/** Brightness of the underlay: its brightest sRGB channel. */
export const FX_UNDERLAY_SHADE = 0.55;
/** How far the underlay pushes the colour away from grey, scaling its HSV saturation (1 = unchanged). */
export const FX_UNDERLAY_SATURATION = 1.5;
/** Chroma below which a colour counts as neutral (no underlay), and above which it gets the full underlay. */
export const FX_UNDERLAY_CHROMA_MIN = 0.08;
export const FX_UNDERLAY_CHROMA_FULL = 0.35;
/** Particle radius (tiles) below which a glow is a spark (no underlay, white core) and above which it is a full glow. */
export const FX_GLOW_SPARK_RADIUS = 0.07;
export const FX_GLOW_LARGE_RADIUS = 0.2;
/** How much of a large glow's core is its hot hue rather than white. */
export const FX_GLOW_HUE_CORE = 0.75;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export const fxSmoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/** 0 for greys/white, 1 for a fully saturated colour. */
export const fxChroma = (rgb: Rgb): number => {
  const max = Math.max(rgb[0], rgb[1], rgb[2]);
  if (max <= 0) return 0;
  return (max - Math.min(rgb[0], rgb[1], rgb[2])) / max;
};

/** The darker, saturated shade drawn under a glow of colour `rgb` (sRGB 0..1). */
export const fxUnderlayRgb = (rgb: Rgb): Rgb => {
  const max = Math.max(rgb[0], rgb[1], rgb[2]);
  if (max <= 0) return [0, 0, 0];
  // Normalise to full value, scale saturation (distance below the brightest channel), then darken.
  const saturate = (c: number): number => clamp01(1 - (1 - c / max) * FX_UNDERLAY_SATURATION) * FX_UNDERLAY_SHADE;
  return [saturate(rgb[0]), saturate(rgb[1]), saturate(rgb[2])];
};

/** Underlay opacity for a glow of colour `rgb` drawn at `opacity`; 0 for neutral colours. */
export const fxUnderlayOpacity = (rgb: Rgb, opacity: number): number =>
  FX_UNDERLAY_OPACITY * fxSmoothstep(FX_UNDERLAY_CHROMA_MIN, FX_UNDERLAY_CHROMA_FULL, fxChroma(rgb)) * clamp01(opacity);

/** 0 for a spark-sized glow, 1 for a large one (radius in tiles). */
export const fxGlowLargeness = (radius: number): number => fxSmoothstep(FX_GLOW_SPARK_RADIUS, FX_GLOW_LARGE_RADIUS, radius);
