import type { FxParticleSim, Rgb } from "./fx-particle-sim.js";
import { fxQualityGovernor } from "./fx-quality.js";

// A one-shot map effect, described once and played by either renderer.
//
// A script fills a particle sim (fx-particle-sim.ts) with everything that
// flies, falls, glows or billows, using spawn delays to lay out its whole
// timeline, and returns the flat ground marks (shockwave rings, flashes) that
// go with it. The true-3D map plays scripts through
// client-map-3d-fx-script-layer/, the 2D canvas through
// client-map-render-2d-fx-scripts/; neither knows which effect it is drawing.
//
// Local space: one unit = one tile, origin at the effect's tile centre,
// +y up, ground at y = 0. `x`/`z` map to world x/y.

export type FxRandom = () => number;

export type FxDensity = {
  /** 1 = full effect; lower values thin every particle family (reduced motion, many simultaneous effects). */
  readonly scale: number;
};

export type FxGroundMark = {
  /** ring: a thin shockwave that expands and fades. flash: a filled glow disc that swells and fades. */
  readonly kind: "ring" | "flash";
  readonly x: number;
  readonly z: number;
  /** Seconds after spawn the mark appears. */
  readonly atSec: number;
  readonly durationSec: number;
  /** Radius in tiles at full size (a ring's end radius; a flash's peak radius). */
  readonly radius: number;
  readonly color: Rgb;
  /** Peak opacity, 0..1. Defaults to 0.85. */
  readonly alpha?: number;
  /** Ring only: radius in tiles the ring expands from. Defaults to 15% of `radius`. */
  readonly fromRadius?: number;
  /**
   * Ring only: band width in tiles at full size, scaling with the ring as it
   * grows. Defaults to a band 14% of the radius in 3D and a fixed hairline in
   * 2D; set it for wide rings (a 30-tile field) that would otherwise be a
   * four-tile-thick smear.
   */
  readonly width?: number;
  /** Fraction (0..1) of the duration a mark holds its peak opacity before fading; defaults to 0. */
  readonly sustain?: number;
};

export type FxScriptOutput = {
  readonly marks: readonly FxGroundMark[];
};

export type FxScript = (sim: FxParticleSim, rand: FxRandom, density: FxDensity) => FxScriptOutput;

/** Seconds until every particle and mark a script produced has finished. */
export const fxScriptDurationSec = (sim: FxParticleSim, output: FxScriptOutput): number => {
  let end = 0;
  for (const particle of sim.particles()) end = Math.max(end, particle.delay + particle.life - particle.age);
  for (const mark of output.marks) end = Math.max(end, mark.atSec + mark.durationSec);
  return end;
};

/** Particle count for a family at a density, never below one. */
export const fxCount = (base: number, density: FxDensity): number => Math.max(1, Math.round(base * density.scale));

export const fxBetween = (rand: FxRandom, min: number, max: number): number => min + (max - min) * rand();

export const fxMix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Hex "#rrggbb" to a 0..1 sRGB triple. */
export const fxHex = (hex: string): Rgb => {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  if (!Number.isFinite(value)) return [1, 1, 1];
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
};

/** Ring/flash progress `ageSec` after the effect spawned: scale 0..1 (eased), current radius in tiles and opacity, or undefined when not showing. */
export const fxMarkFrame = (
  mark: FxGroundMark,
  ageSec: number
): { readonly grow: number; readonly radius: number; readonly opacity: number } | undefined => {
  const since = ageSec - mark.atSec;
  if (since < 0 || since >= mark.durationSec) return undefined;
  const t = since / mark.durationSec;
  const peak = mark.alpha ?? 0.85;
  const sustain = Math.max(0, Math.min(0.95, mark.sustain ?? 0));
  const fade = t <= sustain ? 1 : (1 - t) / (1 - sustain);
  if (mark.kind === "ring") {
    const grow = 1 - (1 - t) * (1 - t);
    const from = mark.fromRadius ?? mark.radius * 0.15;
    return { grow, radius: from + (mark.radius - from) * grow, opacity: peak * fade * fade };
  }
  const grow = 0.5 + 0.5 * Math.min(1, t * 3);
  return { grow, radius: mark.radius * grow, opacity: peak * fade };
};

const reducedMotionQuery = (): boolean => {
  try {
    return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
};

/**
 * Density for a new effect given how many are already playing, the player's
 * reduced-motion setting and the adaptive fx quality (fx-quality.ts).
 */
export const fxDensityFor = (
  liveEffects: number,
  reducedMotion: () => boolean = reducedMotionQuery,
  quality: () => number = () => fxQualityGovernor().quality()
): FxDensity => ({
  scale: (reducedMotion() ? 0.35 : 1) * (liveEffects >= 4 ? 0.55 : 1) * quality()
});

export const prefersReducedFxMotion = reducedMotionQuery;
