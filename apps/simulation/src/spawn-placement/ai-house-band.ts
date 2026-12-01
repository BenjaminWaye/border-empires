// Owner decision 2026-11-30: a human who joins a running season lands at a
// free start site whose nearest AI House territory is 20-35 tiles away
// (wrapped Chebyshev), so a new player meets a House in session one. Before
// this, every join took the site farthest from every empire, which put the
// nearest AI capital 45-65 tiles away.
//
// Only the choice among already-eligible roster sites changes: availability
// (unowned, clear AFC footprint, rival-reach clearance, starter economy) is
// still decided by the caller's isAvailable before any site reaches here.
import { wrappedChebyshevDistance } from "@border-empires/shared";

import { isAiControlledActor } from "../runtime-player-factory.js";

export const AI_HOUSE_BAND_MIN_DISTANCE = 20;
export const AI_HOUSE_BAND_MAX_DISTANCE = 35;
/** Inside the band, the site whose AI distance is nearest this wins. */
export const AI_HOUSE_BAND_TARGET_DISTANCE = 27;

/**
 * Which rule placed a human landing (a join or a knock-out re-landing): "band" (a site inside 20-35), "nearest_band"
 * (no site in the band; the one whose AI distance is nearest it) or "no_ai"
 * (no AI House on the map; the old farthest-from-every-empire pick).
 */
export type AiHouseBandPath = "band" | "nearest_band" | "no_ai";

export type AiHouseBandPreference = {
  /** Wrapped Chebyshev distance to the nearest AI House tile; undefined when no AI House holds land. */
  aiHouseDistanceAt: (x: number, y: number) => number | undefined;
  /** Wrapped Chebyshev distance to the nearest other human House tile; undefined when there is none. */
  otherHumanDistanceAt: (x: number, y: number) => number | undefined;
};

type Coord = { x: number; y: number };

/** How far a distance sits outside the band; 0 inside it. */
export const aiHouseBandGap = (distance: number): number =>
  distance < AI_HOUSE_BAND_MIN_DISTANCE ? AI_HOUSE_BAND_MIN_DISTANCE - distance : distance > AI_HOUSE_BAND_MAX_DISTANCE ? distance - AI_HOUSE_BAND_MAX_DISTANCE : 0;

export const nearestWrappedDistance = (x: number, y: number, coords: readonly Coord[]): number | undefined => {
  let best: number | undefined;
  for (const coord of coords) {
    const distance = wrappedChebyshevDistance(x, y, coord.x, coord.y);
    if (best === undefined || distance < best) best = distance;
    if (best === 0) return 0;
  }
  return best;
};

type Ranked<T extends Coord> = { site: T; gap: number; offTarget: number; humanDistance: number };

// Lower gap, then nearer the target, then farther from other humans, then
// lower y, then lower x: a total order, so the pick never depends on roster order.
const ranksBefore = <T extends Coord>(a: Ranked<T>, b: Ranked<T>): boolean => {
  if (a.gap !== b.gap) return a.gap < b.gap;
  if (a.offTarget !== b.offTarget) return a.offTarget < b.offTarget;
  if (a.humanDistance !== b.humanDistance) return a.humanDistance > b.humanDistance;
  if (a.site.y !== b.site.y) return a.site.y < b.site.y;
  return a.site.x < b.site.x;
};

/**
 * Picks among eligible sites by AI House distance. Returns undefined when no
 * AI House holds land (the caller keeps its farthest-site pick) or when
 * `sites` is empty.
 */
export const pickSiteNearAiHouse = <T extends Coord>(
  sites: readonly T[],
  preference: AiHouseBandPreference
): { site: T; path: Exclude<AiHouseBandPath, "no_ai"> } | undefined => {
  let best: Ranked<T> | undefined;
  for (const site of sites) {
    const aiDistance = preference.aiHouseDistanceAt(site.x, site.y);
    if (aiDistance === undefined) return undefined;
    const ranked: Ranked<T> = {
      site,
      gap: aiHouseBandGap(aiDistance),
      offTarget: Math.abs(aiDistance - AI_HOUSE_BAND_TARGET_DISTANCE),
      humanDistance: preference.otherHumanDistanceAt(site.x, site.y) ?? Infinity
    };
    if (!best || ranksBefore(ranked, best)) best = ranked;
  }
  return best ? { site: best.site, path: best.gap === 0 ? "band" : "nearest_band" } : undefined;
};

/** An AI House is an AI-controlled actor that is not the Insurgents (barbarian-*) system faction. */
export const isAiHouse = (playerId: string, isAi: boolean | undefined): boolean =>
  isAiControlledActor(playerId, isAi) && !playerId.startsWith("barbarian-");

const parseTileKey = (tileKey: string): Coord | undefined => {
  const [x, y] = tileKey.split(",").map(Number);
  return x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
};

/**
 * Builds the preference from each House's territory (its per-owner tile
 * index, not a map-wide scan). Insurgent land never counts as an AI House,
 * and the joining player's own land (normally none) never counts as another human.
 */
export const buildAiHouseBandPreference = (
  players: ReadonlyMap<string, { isAi?: boolean | undefined }>,
  territoryTileKeys: (playerId: string) => Iterable<string>,
  joiningPlayerId: string
): AiHouseBandPreference => {
  const aiCoords: Coord[] = [];
  const humanCoords: Coord[] = [];
  for (const [playerId, player] of players) {
    if (playerId === joiningPlayerId || playerId.startsWith("barbarian-")) continue;
    const into = isAiHouse(playerId, player.isAi) ? aiCoords : isAiControlledActor(playerId, player.isAi) ? undefined : humanCoords;
    if (!into) continue;
    for (const tileKey of territoryTileKeys(playerId)) {
      const coord = parseTileKey(tileKey);
      if (coord) into.push(coord);
    }
  }
  return {
    aiHouseDistanceAt: (x, y) => nearestWrappedDistance(x, y, aiCoords),
    otherHumanDistanceAt: (x, y) => nearestWrappedDistance(x, y, humanCoords)
  };
};
