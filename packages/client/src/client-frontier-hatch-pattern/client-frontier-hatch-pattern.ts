// The frontier hatch's dash pattern, shared by the 3D overlay shader
// (client-map-3d-frontier-hatch.ts), the 2D canvas
// (client-map-render-frontier-hatch-2d.ts) and the claim plate that draws it
// in (client-claim-stripes.ts). Three-free.
//
// Owner-colour diagonal dashes over a faint wash. The dashes keep a roughly
// constant size on screen: each renderer measures how many pixels a tile
// covers and picks a density from a power-of-two ladder (stripePairsPerTile
// at the closest zoom, halving down to minStripePairsPerTile), so zooming out
// makes the dashes fatter and further apart on the map instead of shrinking
// them into a sub-pixel moire. The pattern is anchored to world tile
// coordinates (x east, y south; 3D world x/z, 1 unit per tile), so it runs on
// across tile seams at every density, including under one pair per tile.
//
// In world terms, with n stripe pairs per tile:
//   t     = (x + y) * n        stripe m is centred on t = m, period 1
//   along = (x - y) * n / dashPeriod + m / 2    (each row of dashes staggered half a dash)
// dashPeriod = 2 keeps the pattern repeating every frontierHatchRepeatTiles(n)
// whole tiles, which is what lets the 2D canvas bake it into small tiles.

export type FrontierHatch = {
  readonly stripeOpacity: number;
  readonly gapOpacity: number;
  /** Densest step of the ladder (closest zoom), in stripe pairs per tile. Power of two. */
  readonly stripePairsPerTile: number;
  /** Sparsest step of the ladder (furthest zoom); a power of two, may be below 1. */
  readonly minStripePairsPerTile: number;
  /** Target perpendicular stripe spacing on screen, in CSS pixels. */
  readonly screenSpacingPx: number;
  /** Half-width of a stripe as a fraction of the stripe period (0..0.5). */
  readonly stripeHalfWidth: number;
  /** Half-length of a dash as a fraction of the dash period (0..0.5); 0.5 draws solid stripes. */
  readonly dashHalfLength: number;
};

export const DEFAULT_FRONTIER_HATCH: FrontierHatch = {
  stripeOpacity: 0.7,
  gapOpacity: 0.1,
  stripePairsPerTile: 4,
  minStripePairsPerTile: 0.25,
  screenSpacingPx: 16,
  stripeHalfWidth: 0.17,
  dashHalfLength: 0.36
};

/** Dash period along a stripe, in stripe periods. Fixed: see the header. */
export const FRONTIER_HATCH_DASH_PERIOD = 2;

const levelRange = (hatch: FrontierHatch): { minL: number; maxL: number } => {
  const minL = Math.log2(hatch.minStripePairsPerTile);
  return { minL, maxL: Math.max(minL, Math.log2(hatch.stripePairsPerTile)) };
};

/** Continuous ladder position (log2 of pairs per tile) for a tile `pxPerTile` CSS pixels wide. */
export const frontierHatchLevel = (hatch: FrontierHatch, pxPerTile: number): number => {
  const { minL, maxL } = levelRange(hatch);
  const l = Math.log2(Math.max(1e-6, pxPerTile) / (hatch.screenSpacingPx * Math.SQRT2));
  return Math.min(maxL, Math.max(minL, l));
};

/** Stripe pairs per tile at `pxPerTile`: the ladder step the 2D canvas draws (3D crossfades to the next). */
export const frontierHatchPairs = (hatch: FrontierHatch, pxPerTile: number): number =>
  2 ** Math.floor(frontierHatchLevel(hatch, pxPerTile));

/** Whole tiles after which the pattern at `pairs` per tile repeats, in x and in y. */
export const frontierHatchRepeatTiles = (pairs: number): number => Math.max(1, Math.round(1 / pairs));

const fract = (v: number): number => v - Math.floor(v);

/** Share of the ground the dashes cover (stripe width times dash length). */
export const frontierHatchCoverage = (hatch: FrontierHatch): number =>
  Math.min(1, 2 * hatch.stripeHalfWidth) * Math.min(1, 2 * hatch.dashHalfLength);

/** Mean opacity of the hatch: what it reads as from afar, and what each renderer fades to once dashes go sub-pixel. */
export const frontierHatchMeanOpacity = (hatch: FrontierHatch): number =>
  hatch.gapOpacity + (hatch.stripeOpacity - hatch.gapOpacity) * frontierHatchCoverage(hatch);

/** 1 on a dash, 0 between, at world tile coordinates (x, y) and `pairs` per tile. Mirrors the GLSL. */
export const frontierHatchDashAt = (hatch: FrontierHatch, x: number, y: number, pairs: number): number => {
  const t = (x + y) * pairs;
  const m = Math.floor(t + 0.5);
  if (Math.abs(t - m) >= hatch.stripeHalfWidth) return 0;
  const along = (x - y) * pairs / FRONTIER_HATCH_DASH_PERIOD + m * 0.5;
  return Math.abs(fract(along) - 0.5) < hatch.dashHalfLength ? 1 : 0;
};

const glsl = (value: number): string => value.toFixed(4);

/**
 * GLSL helpers for a fragment shader: `frontierHatchPattern(p, n)` (dash
 * coverage 0..1 at world xz `p`, antialiased) and `frontierHatchLevel(p)`
 * (ladder position from screen derivatives). Needs the
 * uFrontierHatchPixelRatio uniform (frontierHatchPixelRatio).
 */
export const frontierHatchGlsl = (hatch: FrontierHatch): string => {
  const { minL, maxL } = levelRange(hatch);
  return `uniform float uFrontierHatchPixelRatio;
float frontierHatchPattern( vec2 p, float n ) {
  float t = ( p.x + p.y ) * n;
  float m = floor( t + 0.5 );
  // Derivatives of n-free values times n: n is picked per pixel, so where
  // the ladder steps between neighbouring pixels the derivative of t would see the
  // jump in n * (p.x + p.y) and blur a line across the hatch.
  float aa = fwidth( p.x + p.y ) * n * 0.75;
  float stripe = 1.0 - smoothstep( ${glsl(hatch.stripeHalfWidth)} - aa, ${glsl(hatch.stripeHalfWidth)} + aa, abs( t - m ) );
  float along = ( p.x - p.y ) * n / ${glsl(FRONTIER_HATCH_DASH_PERIOD)};
  float aa2 = fwidth( p.x - p.y ) * n / ${glsl(FRONTIER_HATCH_DASH_PERIOD)} * 0.75;
  float c2 = abs( fract( along + m * 0.5 ) - 0.5 );
  return stripe * ( 1.0 - smoothstep( ${glsl(hatch.dashHalfLength)} - aa2, ${glsl(hatch.dashHalfLength)} + aa2, c2 ) );
}
float frontierHatchLevel( vec2 p ) {
  float tileStep = max( max( length( dFdx( p ) ), length( dFdy( p ) ) ), 1e-5 );
  float pxPerTile = 1.0 / ( tileStep * uFrontierHatchPixelRatio );
  return clamp( log2( pxPerTile / ${glsl(hatch.screenSpacingPx * Math.SQRT2)} ), ${glsl(minL)}, ${glsl(maxL)} );
}
// How far (0..1) to crossfade from ladder step floor(level) to the next one up.
float frontierHatchBlend( float level ) {
  float lo = floor( level );
  return lo >= ${glsl(maxL)} ? 0.0 : smoothstep( 0.6, 1.0, level - lo );
}
// 1 once the stripes at n pairs per tile are too fine to draw without moire.
float frontierHatchSubPixel( vec2 p, float n ) {
  return smoothstep( 0.2, 0.5, fwidth( p.x + p.y ) * n );
}`;
};

/** Renderer pixel ratio, shared by every hatch material so screenSpacingPx stays in CSS pixels. */
export const frontierHatchPixelRatio = { value: 1 };

// Every step of the ladder repeats within this many tiles (frontierHatchRepeatTiles).
const ORIGIN_REPEAT_TILES = 4;
const originPhase: [number, number] = [0, 0];
let sceneOrigin: { readonly camX: number; readonly camY: number } = { camX: 0, camY: 0 };

/**
 * World tile of the 3D scene's origin, reduced to the pattern's repeat (which
 * also keeps the shader's coordinates small). 3D scene x/z are tile offsets
 * from a camera-following origin, so adding this anchors the dashes to the
 * world: they stay put when the scene re-centres. Read by three on each draw.
 */
export const frontierHatchOrigin = {
  get value(): [number, number] {
    originPhase[0] = ((sceneOrigin.camX % ORIGIN_REPEAT_TILES) + ORIGIN_REPEAT_TILES) % ORIGIN_REPEAT_TILES;
    originPhase[1] = ((sceneOrigin.camY % ORIGIN_REPEAT_TILES) + ORIGIN_REPEAT_TILES) % ORIGIN_REPEAT_TILES;
    return originPhase;
  }
};

/** Makes `origin` (the 3D map's scene origin, mutated in place) the one the hatch reads; returns it. */
export const bindFrontierHatchSceneOrigin = <T extends { camX: number; camY: number }>(origin: T): T => {
  sceneOrigin = origin;
  return origin;
};
