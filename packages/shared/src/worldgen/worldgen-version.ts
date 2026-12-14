// Split out so worldgen.ts (already at the repo's 500-line file cap) doesn't
// grow. Bump CURRENT_WORLDGEN_VERSION when a worldgen algorithm change
// (region/hill/biome noise, thresholds) would alter output for an EXISTING
// seed. New seasons stamp this into SimulationSeasonState.worldgenVersion at
// creation; setWorldSeed's 3rd arg (in worldgen.ts) must be re-passed with
// that stamped value on every resume/render (server AND client) so an
// already-running season keeps reproducing whatever version it was generated
// under, instead of silently picking up "latest" and drifting mid-game --
// see the terrain-variation-blob writeup in the PR that added this.
// v13: every strategic deposit field (TITANIUM/UMBRITE/GEMS) is re-placed
// after town placement if needed so it sits within refinery reach of a town
// and off every town tile, dock and support ring
// (game-domain server-worldgen-strategic-reach.ts). Existing worlds keep their
// saved deposits; this only changes newly generated maps.
// v14: the polar bands are snow land with white mountain ridges and peak
// clusters instead of solid mountain (worldgen-polar.ts).
export const CURRENT_WORLDGEN_VERSION = 14;
// v12 adds habitat-based frontier deposits in separated groups of 1–3 tiles.
// v11: v10 + edge rivers start at headwater corners beside a mountain where
// they can (worldgen-rivers-edge.ts), so the client draws them flowing out of
// it. Its own version because staging already runs v10 seasons.
// v10 (continents maps; see the gates below): several separate continents
// chosen by area target with a rift seaway between them (worldgen-plates.ts,
// worldgen-continent-shelf.ts); natural coastlines from coast detail, fine
// sample displacement and gentler smoothing (worldgen-continent-score.ts,
// worldgen-island-pruning.ts); thin wandering mountain ranges with hill
// foothills (worldgen-natural-ranges.ts, worldgen-hills.ts); small irregular
// atolls in deep ocean (worldgen-atoll-shape.ts) and coastal island chains
// (worldgen-island-chain.ts).
// v9: v8 + rivers along tile edges (worldgen-rivers-edge.ts), GRASSLAND/bright
// PLAINS split, lake-only MARSH (worldgen-visual-biome.ts)

let state = 1; // default = pre-versioning legacy behavior (matches setWorldSeed's own default)

export const setWorldgenVersionState = (version: number): void => {
  state = version;
};

export const worldgenVersion = (): number => state;

// Gate for the v10 shape fixes above. Older seasons keep their stamped
// version, so they keep regenerating the exact geometry they were played on.
export const NATURAL_RANGE_SHAPE_MIN_WORLDGEN_VERSION = 10;
export const naturalRangeShapeActive = (): boolean => state >= NATURAL_RANGE_SHAPE_MIN_WORLDGEN_VERSION;
export const continentSeparationActive = (): boolean => state >= NATURAL_RANGE_SHAPE_MIN_WORLDGEN_VERSION;
