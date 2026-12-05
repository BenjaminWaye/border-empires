// GLSL shared by the unexplored storm (client-map-3d-unexplored-storm-shader.ts)
// and the clip patched into the natural features under it
// (client-map-3d-unexplored-storm-clip.ts), so both cut the fog's contour at
// the same place: value noise, the contour level, and the blurred deep-fog
// field read from the mask's G channel.
//
// Every shader that carries this needs the `uStormNoise` uniform
// (stormNoiseUniform() in client-map-3d-storm-noise-texture.ts).

import { STORM_NOISE_SIZE } from "../client-map-3d-storm-noise-texture/client-map-3d-storm-noise-texture.js";

const NOISE_SIZE = STORM_NOISE_SIZE.toFixed(1);

export const STORM_FIELD_GLSL = `
uniform sampler2D uStormNoise;
// Value noise over the baked integer lattice hash (see
// client-map-3d-storm-noise-texture.ts): one bilinear read at the
// smoothstep-eased position instead of four per-pixel hashes. Continuous
// across cell edges by construction, so the fog never breaks into offset
// cell-sized rectangles (what the integer hash first fixed on some phones).
float stormNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return texture2D(uStormNoise, (mod(i, ${NOISE_SIZE}) + u + 0.5) / ${NOISE_SIZE}).r;
}
float stormFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * stormNoise(p); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; }
  return v / 0.9375;
}

// Contour level in the deep-fog field: ~0.2-0.35 tile into a ring tile, so
// the shroud covers most of it and leaves only a glimpse of its ground.
const float STORM_EDGE = 0.24;

// The deep-fog field at mask uv: bilinear + a 5-tap average, which rounds
// the contour instead of notching or pinching it at tile corners.
float stormSoftField(sampler2D mask, vec2 uv, vec2 maskSize) {
  vec2 tap = 0.32 / maskSize;
  return (texture2D(mask, uv).g * 2.0
    + texture2D(mask, uv + vec2(tap.x, tap.y)).g + texture2D(mask, uv + vec2(-tap.x, tap.y)).g
    + texture2D(mask, uv + vec2(tap.x, -tap.y)).g + texture2D(mask, uv + vec2(-tap.x, -tap.y)).g) / 6.0;
}

// Distance (tiles) from a scene point to the nearest explored tile among its
// 3x3 neighbourhood, capped at 1. A tile counts in proportion to how
// explored it is: its R (1 = unexplored) is added to the distance, so a tile
// rolling back pulls the contour in smoothly rather than all at once.
// Outside the mask counts as unexplored.
float stormExploredDistance(sampler2D mask, vec2 maskMin, vec2 maskSize, vec2 sceneXZ) {
  vec2 tile = floor(sceneXZ);
  float best = 1.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 t = tile + vec2(float(i), float(j));
      vec2 uv = (t + 0.5 - maskMin) / maskSize;
      if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
      float unexplored = texture2D(mask, uv).r;
      if (unexplored > 0.998) continue;
      vec2 q = max(max(t - sceneXZ, sceneXZ - (t + 1.0)), 0.0);
      best = min(best, length(q) + unexplored);
    }
  }
  return best;
}

// The contour never comes closer than this to explored land. Where the
// rounded deep-fog field alone would cut across an explored tile's convex
// corner (the storm never draws on explored tiles, so the tile's square
// corner would poke out past the brass edge), it arcs around the corner.
const float STORM_CLEARANCE = 0.2;
float stormClearanceField(float s, float exploredDistance) {
  return min(s, STORM_EDGE * exploredDistance / STORM_CLEARANCE);
}

// The contour's wobble, in world coords drifting with the clouds.
float stormEdgeNoise(vec2 worldXZ, float time) {
  return stormFbm(worldXZ * 0.9 + vec2(time * 0.09, time * 0.035) * 0.3);
}
`;
