import { DEFAULT_FRONTIER_HATCH } from "../client-map-3d-settled-edge-glow/client-map-3d-frontier-hatch.js";
import type { ExpandCrewStep } from "../client-expand-crew/client-expand-crew.js";

// A tile being claimed paints itself in the frontier hatch's own diagonal
// stripes (client-map-3d-frontier-hatch.ts, client-map-render-frontier-
// hatch-2d.ts), drawn in one line at a time from the side the claim comes
// from, instead of a solid square growing over the tile. When the last stripe
// lands the tile looks exactly like the frontier it becomes. Shared by the 3D
// claim plate (client-map-3d-frontier-claim-plate/) and the 2D expand crew
// layer (client-expand-crew-2d/), so both renderers draw the same stripes on
// the same clock. Three-free.
//
// Stripe geometry matches the hatch: with P stripe pairs per tile, stripe m
// is centred on the line u + v = m / P in tile-local (u, v) (u east, v south),
// m = 0..2P, half a period wide; the corner stripes are clipped by the tile.

export const CLAIM_STRIPE_PAIRS = Math.max(1, Math.round(DEFAULT_FRONTIER_HATCH.stripePairsPerTile));
export const CLAIM_STRIPE_COUNT = CLAIM_STRIPE_PAIRS * 2 + 1;
// Each stripe draws in over this many stripe-slots of the claim, so the next
// one starts before the last has finished: a sweep, not a stutter.
export const CLAIM_STRIPE_SPREAD = 2;
export const CLAIM_STRIPE_OPACITY = DEFAULT_FRONTIER_HATCH.stripeOpacity;
export const CLAIM_GAP_OPACITY = DEFAULT_FRONTIER_HATCH.gapOpacity;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** True when the stripes should start from the bottom-right corner: the claim comes from the south or east. */
export const claimStripesReversed = (fromStep: ExpandCrewStep | undefined): boolean =>
  fromStep !== undefined && fromStep.dx + fromStep.dy > 0;

/** How much (0..1) of stripe `m` is drawn at claim progress `progress` (0..1). */
export const claimStripeDrawn = (m: number, progress: number, reversed: boolean): number => {
  const order = reversed ? CLAIM_STRIPE_COUNT - 1 - m : m;
  return clamp01((clamp01(progress) * (CLAIM_STRIPE_COUNT - 1 + CLAIM_STRIPE_SPREAD) - order) / CLAIM_STRIPE_SPREAD);
};

export type ClaimStripeSegment = { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };

/** The drawn part of every started stripe, as tile-local centre-line segments (2D canvas path). */
export const claimStripeSegments = (progress: number, reversed: boolean): ClaimStripeSegment[] => {
  const segments: ClaimStripeSegment[] = [];
  for (let m = 0; m < CLAIM_STRIPE_COUNT; m += 1) {
    const drawn = claimStripeDrawn(m, progress, reversed);
    if (drawn <= 0) continue;
    const c = m / CLAIM_STRIPE_PAIRS;
    const lo = Math.max(0, c - 1);
    const hi = Math.min(1, c);
    const end = lo + (hi - lo) * drawn;
    segments.push({ x0: lo, y0: c - lo, x1: end, y1: c - end });
  }
  return segments;
};

/** Perpendicular width of one stripe, as a fraction of the tile edge. */
export const CLAIM_STRIPE_WIDTH = 0.5 / CLAIM_STRIPE_PAIRS / Math.SQRT2;

const glsl = (value: number): string => value.toFixed(4);

/**
 * Fragment chunk for the 3D plate: expects `vec2 claimUv` (tile-local u, v),
 * `uClaimProgress` and `uClaimReverse`, and sets diffuseColor.a outright.
 */
export const CLAIM_STRIPES_GLSL = `{
  float pairs = ${CLAIM_STRIPE_PAIRS.toFixed(1)};
  float count = ${CLAIM_STRIPE_COUNT.toFixed(1)};
  float spread = ${CLAIM_STRIPE_SPREAD.toFixed(1)};
  float t = ( claimUv.x + claimUv.y ) * pairs;
  float m = floor( t + 0.5 );
  float order = uClaimReverse > 0.5 ? count - 1.0 - m : m;
  float drawn = clamp( ( clamp( uClaimProgress, 0.0, 1.0 ) * ( count - 1.0 + spread ) - order ) / spread, 0.0, 1.0 );
  float c = m / pairs;
  float lo = max( 0.0, c - 1.0 );
  float hi = min( 1.0, c );
  // Position along the stripe from its first end, by u - v (constant across
  // the stripe's width, so the drawn end is a clean cut).
  float along = ( claimUv.x - claimUv.y - ( 2.0 * lo - c ) ) / max( 0.0001, 2.0 * ( hi - lo ) );
  float onStroke = drawn <= 0.0 ? 0.0 : drawn >= 1.0 ? 1.0 : step( along, drawn );
  float tri = abs( fract( t ) - 0.5 );
  float aa = fwidth( t );
  float stripe = smoothstep( 0.25 - aa * 0.75, 0.25 + aa * 0.75, tri ) * onStroke;
  float claimed = mix( ${glsl(CLAIM_GAP_OPACITY)} * clamp( uClaimProgress, 0.0, 1.0 ), ${glsl(CLAIM_STRIPE_OPACITY)}, stripe );
  // Stripes gone sub-pixel (far zoom): fade toward the drawn share of the
  // average, as the frontier hatch does, instead of shimmering.
  diffuseColor.a = mix( claimed, ${glsl((CLAIM_GAP_OPACITY + CLAIM_STRIPE_OPACITY) / 2)} * clamp( uClaimProgress, 0.0, 1.0 ), smoothstep( 0.2, 0.5, aa ) );
}`;
