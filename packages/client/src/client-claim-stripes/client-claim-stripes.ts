import {
  DEFAULT_FRONTIER_HATCH,
  frontierHatchGlsl,
  frontierHatchMeanOpacity,
  type FrontierHatch
} from "../client-frontier-hatch-pattern/client-frontier-hatch-pattern.js";
import type { ExpandCrewStep } from "../client-expand-crew/client-expand-crew.js";

// A tile being claimed draws the frontier hatch's own dashes in
// (client-frontier-hatch-pattern.ts), one stripe at a time from the side the
// claim comes from, each stripe running in along its length, instead of a
// solid square growing over the tile. The dashes are the hatch's own at the
// current zoom, world-anchored, so when the last stripe lands the tile looks
// exactly like the frontier it becomes. Shared by the 3D claim plate
// (client-map-3d-frontier-claim-plate/) and the 2D expand crew layer
// (client-expand-crew-2d/), so both renderers draw on the same clock.
// Three-free.
//
// Tile-local (u, v) run 0..1 east and south. A stripe's place in the sweep is
// where its centre line u + v = sigma crosses the tile (sigma / 2, clamped);
// the drawn part of it is where u - v (from -1) is behind its drawn share.

export const CLAIM_STRIPE_OPACITY = DEFAULT_FRONTIER_HATCH.stripeOpacity;
export const CLAIM_GAP_OPACITY = DEFAULT_FRONTIER_HATCH.gapOpacity;
// Each stripe draws in over this share of the claim, so the next one starts
// before the last has finished: a sweep, not a stutter.
export const CLAIM_STRIPE_SPREAD = 0.25;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** True when the stripes should start from the bottom-right corner: the claim comes from the south or east. */
export const claimStripesReversed = (fromStep: ExpandCrewStep | undefined): boolean =>
  fromStep !== undefined && fromStep.dx + fromStep.dy > 0;

/** How much (0..1) of a stripe at sweep position `place` (0..1 across the tile) is drawn at claim progress `progress`. */
export const claimStripeDrawn = (place: number, progress: number, reversed: boolean): number => {
  const order = reversed ? 1 - clamp01(place) : clamp01(place);
  return clamp01((clamp01(progress) * (1 + CLAIM_STRIPE_SPREAD) - order) / CLAIM_STRIPE_SPREAD);
};

export type ClaimStripeBand = readonly (readonly [number, number])[];

/**
 * The drawn part of every started stripe of tile (wx, wy) at `pairs` stripe
 * pairs per tile, as tile-local quads (u, v corners) a full stripe period
 * wide. The 2D plate clips the hatch's dashes to these.
 */
export const claimStripeBands = (wx: number, wy: number, pairs: number, progress: number, reversed: boolean): ClaimStripeBand[] => {
  const bands: ClaimStripeBand[] = [];
  const half = 0.5 / pairs;
  const base = wx + wy;
  for (let m = Math.ceil((base - half) * pairs); m / pairs - base <= 2 + half; m += 1) {
    const sigma = m / pairs - base;
    const drawn = claimStripeDrawn(sigma / 2, progress, reversed);
    if (drawn <= 0) continue;
    const end = drawn >= 1 ? 1.01 : 2 * drawn - 1;
    const corners: [number, number][] = [[sigma - half, -1.01], [sigma + half, -1.01], [sigma + half, end], [sigma - half, end]];
    bands.push(corners.map(([s, d]) => [(s + d) / 2, (s - d) / 2] as const));
  }
  return bands;
};

const glsl = (value: number): string => value.toFixed(4);

/**
 * Fragment chunk for the 3D plate: expects `vec2 claimUv` (tile-local u, v),
 * `vec2 claimPos` (world x/z), `uClaimProgress` and `uClaimReverse`, and sets
 * diffuseColor.a outright. claimStripesGlslHelpers goes in the preamble.
 */
export const claimStripesGlslHelpers = (hatch: FrontierHatch = DEFAULT_FRONTIER_HATCH): string => `${frontierHatchGlsl(hatch)}
float claimStripe( vec2 p, vec2 uv, float n ) {
  float m = floor( ( p.x + p.y ) * n + 0.5 );
  float place = clamp( ( m / n - ( p.x + p.y ) + uv.x + uv.y ) * 0.5, 0.0, 1.0 );
  float order = uClaimReverse > 0.5 ? 1.0 - place : place;
  float drawn = clamp( ( clamp( uClaimProgress, 0.0, 1.0 ) * ${glsl(1 + CLAIM_STRIPE_SPREAD)} - order ) / ${glsl(CLAIM_STRIPE_SPREAD)}, 0.0, 1.0 );
  float along = ( uv.x - uv.y + 1.0 ) * 0.5;
  float onStroke = drawn <= 0.0 ? 0.0 : drawn >= 1.0 ? 1.0 : step( along, drawn );
  return frontierHatchPattern( p, n ) * onStroke;
}`;

export const CLAIM_STRIPES_GLSL = `{
  float progress = clamp( uClaimProgress, 0.0, 1.0 );
  float level = frontierHatchLevel( claimPos );
  float lo = exp2( floor( level ) );
  float stripe = mix( claimStripe( claimPos, claimUv, lo ), claimStripe( claimPos, claimUv, lo * 2.0 ), frontierHatchBlend( level ) );
  float claimed = mix( ${glsl(CLAIM_GAP_OPACITY)} * progress, ${glsl(CLAIM_STRIPE_OPACITY)}, stripe );
  // Stripes gone sub-pixel (far zoom): fade toward the drawn share of the
  // average, as the frontier hatch does, instead of shimmering.
  diffuseColor.a = mix( claimed, ${glsl(frontierHatchMeanOpacity(DEFAULT_FRONTIER_HATCH))} * progress, frontierHatchSubPixel( claimPos, lo ) );
}`;
