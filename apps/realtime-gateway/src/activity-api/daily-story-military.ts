// The "Military Buildup" daily-story headline: who finished the most
// fortifications and siege works today (TopMilitaryBuilder24h, counted
// sim-side in apps/simulation/src/military-build-log/).
//
// Replaces "Bloodiest Battle" (owner, 2026-12-10). That headline named the
// day's single costliest assault, and an assault's cost rises with the
// defender's fort tier, so it only ever pointed at the highest fort in play
// and nearly always ended "thrown back". Who is arming up is a choice a
// player made today, and a warning to their neighbours.
import type { ActivityApiResponse, DailyStoryEvent } from "@border-empires/game-domain";

import { normalizeSignificance, SIGNIFICANCE_SCALE } from "./daily-story-significance.js";
import { formatCount, pluralize, story } from "./daily-story-text.js";

// One or two forts is routine upkeep, not a buildup; below this the day has
// nothing to say about who is arming.
export const MIN_MILITARY_WORKS_FOR_STORY = 3;

// Ceiling on this headline's rank. Military works are cheap (a Palisade costs
// no gold and builds in minutes, a Siege Battery in one), so an empire
// spamming them -- or an AI planner fortifying a long border -- would score
// past every real event on the unclamped scale and take a digest slot daily.
// 60 keeps it below a sworn or broken oath (70/80) and any sizeable defeat or
// war, while still outranking quiet-day filler.
export const MILITARY_BUILDUP_MAX_SIGNIFICANCE = 60;

const breakdown = (fortifications: number, siegeWorks: number): string => {
  if (siegeWorks === 0) return `${pluralize(fortifications, "fortification")} finished`;
  if (fortifications === 0) return `${pluralize(siegeWorks, "siege work")} finished`;
  return `${formatCount(fortifications + siegeWorks)} finished: ${pluralize(fortifications, "fortification")} and ${pluralize(siegeWorks, "siege work")}`;
};

export const buildMilitaryBuildup = (builder: ActivityApiResponse["topMilitaryBuilder24h"] | undefined): DailyStoryEvent | undefined => {
  if (!builder || builder.built < MIN_MILITARY_WORKS_FOR_STORY) return undefined;
  return story({
    type: "MILITARY_BUILDUP",
    headline: "Military Buildup",
    text: `${builder.builderName} built more military works than any empire today — ${breakdown(builder.fortifications, builder.siegeWorks)}.`,
    significance: Math.min(normalizeSignificance(builder.built, SIGNIFICANCE_SCALE.militaryWorks), MILITARY_BUILDUP_MAX_SIGNIFICANCE),
    players: [builder.builderName]
  }, [builder.builderId]);
};
