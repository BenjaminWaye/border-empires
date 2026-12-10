// Map coordinates for daily-story headlines that are about a place, picked
// only from frontline hotspots GET /api/activity already carries -- never
// invented. The marketing-clip recorder (scripts/marketing-clips/) points the
// camera at a story's x/y and skips stories without one. The story text never
// changes: a location is metadata, not narration.
import type { DailyStoryEvent, FrontlineHotspotView } from "@border-empires/game-domain";

export type StoryLocation = { x: number; y: number };

// Most flips first; ties go to the bloodier tile, then the lower tileId, so
// the same snapshot always films the same place.
const compareHotspots = (a: FrontlineHotspotView, b: FrontlineHotspotView): number =>
  b.flips24h - a.flips24h || b.manpowerLost24h - a.manpowerLost24h || a.tileId.localeCompare(b.tileId);

const busiestHotspot = (
  hotspots: readonly FrontlineHotspotView[],
  matches: (hotspot: FrontlineHotspotView) => boolean
): StoryLocation | undefined => {
  const top = hotspots.filter((hotspot) => hotspot.flips24h > 0 && matches(hotspot)).sort(compareHotspots)[0];
  return top ? { x: top.x, y: top.y } : undefined;
};

/** The busiest hotspot one player is contesting -- where their day's fighting was. */
export const hotspotForPlayer = (
  hotspots: readonly FrontlineHotspotView[],
  playerId: string
): StoryLocation | undefined => busiestHotspot(hotspots, (hotspot) => hotspot.contestedBy.includes(playerId));

/** The busiest hotspot contested by BOTH players -- the front between them. */
export const hotspotBetween = (
  hotspots: readonly FrontlineHotspotView[],
  playerA: string,
  playerB: string
): StoryLocation | undefined =>
  busiestHotspot(hotspots, (hotspot) => hotspot.contestedBy.includes(playerA) && hotspot.contestedBy.includes(playerB));

/**
 * Where a war between two players is being fought: the busiest hotspot they
 * both contest, else the busiest one either contests (the pair's own front
 * didn't make the hotspot list, but one side's did), else nowhere.
 */
export const hotspotForWar = (
  hotspots: readonly FrontlineHotspotView[],
  playerA: string,
  playerB: string
): StoryLocation | undefined =>
  hotspotBetween(hotspots, playerA, playerB) ??
  busiestHotspot(hotspots, (hotspot) => hotspot.contestedBy.includes(playerA) || hotspot.contestedBy.includes(playerB));

const locationFor = (event: DailyStoryEvent, hotspots: readonly FrontlineHotspotView[]): StoryLocation | undefined => {
  const [first, second] = event.participantIds;
  if (first === undefined) return undefined;
  switch (event.type) {
    case "OPEN_WAR":
      return second === undefined ? undefined : hotspotForWar(hotspots, first, second);
    // One empire's fighting day: losing ground, attacking, or being attacked.
    case "BIGGEST_DEFEAT":
    case "FIERCEST_ATTACKER":
    case "TOUGHEST_TARGET":
      return hotspotForPlayer(hotspots, first);
    // Only where the two former allies now contest the same ground. A front
    // either of them has with a third House says nothing about the betrayal.
    case "ALLIANCE_BROKEN":
      return second === undefined ? undefined : hotspotBetween(hotspots, first, second);
    // No honest place in the data the activity API assembles: an oath, raw
    // expansion, economy, manpower, military works and the standing are about
    // a whole empire, and the response carries no capital or town position.
    // Fiercest Fighting is located from its own hotspot when built.
    default:
      return undefined;
  }
};

/**
 * Adds x/y to a story that is about a place and has none yet. Mutates and
 * returns the same event: story() hid participantIds/dashboardText as
 * non-enumerable, and a spread copy would drop them.
 */
export const locateStory = <T extends DailyStoryEvent | undefined>(event: T, hotspots: readonly FrontlineHotspotView[]): T => {
  if (!event || typeof event.x === "number") return event;
  const location = locationFor(event, hotspots);
  return location ? Object.assign(event, location) : event;
};
