// Turns the already-computed, already-name-hydrated halves of GET
// /api/activity into a ranked "daily story" — a handful of narrated
// headlines a human would actually want to read or share, instead of raw
// leaderboard rows. Pure and derives everything from data the activity API
// already assembles (activity-api-response.ts); no new sim-side tracking.
//
// Voice: a war correspondent, not a spreadsheet. Active verbs ("hurled",
// "carved off", "broke through"), numbers grouped ("18,730"), and every cost
// paired with what it bought -- a reader should learn who is winning, not
// just how much was spent. Still no exclamation points, and every adjective
// must be true of the data (no "heroic" defence that lost 400 tiles).
import type {
  ActivityApiResponse,
  DailyStoryEvent,
  DailyStoryEventType
} from "@border-empires/game-domain";

import { buildFiercestAttacker, buildFiercestFighting, buildToughestTarget } from "./daily-story-combat.js";
import { locateStory } from "./daily-story-location.js";
import { FIXED_SIGNIFICANCE, normalizeSignificance, SIGNIFICANCE_SCALE } from "./daily-story-significance.js";
import { lossDetailSentence, netLossPhrase, netTilesLostOf } from "./daily-story-defeat.js";
import { formatCount, pluralize, story } from "./daily-story-text.js";
import { buildMilitaryBuildup } from "./daily-story-military.js";
import { buildWorldbreakerShot, type WorldbreakerStrikeInput } from "./daily-story-worldbreaker.js";
import { buildEconomyBoom, buildManpowerSurge } from "./player-growth.js";

type DailyStoryInput = Pick<
  ActivityApiResponse,
  | "wars"
  | "territoryMomentum"
  | "biggestSwing24h"
  | "frontlineHotspots"
  | "alliances"
  | "allianceBreaks"
  | "powerScore"
  | "fiercestAttacker24h"
  | "toughestTarget24h"
  | "growth"
> & {
  /** Optional: absent when the sim predates the military build log. */
  topMilitaryBuilder24h?: ActivityApiResponse["topMilitaryBuilder24h"];
  /** Optional: the gateway's Sovereign Siege Engine strike log, absent where it isn't wired. */
  worldbreakerStrikes?: readonly WorldbreakerStrikeInput[];
  /** The time "today" is measured back from, so a bond sworn last week isn't news. */
  now: number;
};

// alliances/allianceBreaks carry raw player ids on the wire (see
// social-activity-views.ts — that's a deliberate, separate decision from the
// *Name fields wars/territoryMomentum/etc. carry), so the story builder
// needs the same name resolver activity-api-response.ts already builds to
// narrate them.
type PlayerNameResolver = (playerId: string) => string;

const buildBiggestDefeat = (
  swing: DailyStoryInput["biggestSwing24h"],
  territoryMomentum: DailyStoryInput["territoryMomentum"]
): DailyStoryEvent | undefined => {
  const net = netTilesLostOf(swing, territoryMomentum);
  if (!swing || net === undefined) return undefined;
  return story({
    type: "BIGGEST_DEFEAT",
    headline: "Heaviest Defeat",
    text:
      `${swing.playerName} lost ${netLossPhrase(swing, net, territoryMomentum)} today — more than any other empire.` +
      lossDetailSentence(swing, net),
    significance: normalizeSignificance(net, SIGNIFICANCE_SCALE.tileCount),
    players: [swing.playerName]
  }, [swing.playerId]);
};

const buildOpenWar = (wars: DailyStoryInput["wars"]): DailyStoryEvent | undefined => {
  if (wars.length === 0) return undefined;
  // Ranked and scored on distinct tiles, the same number the text quotes.
  const top = [...wars].sort((a, b) => b.tilesContested24h - a.tilesContested24h)[0];
  if (!top || top.tilesContested24h <= 0) return undefined;
  return story({
    type: "OPEN_WAR",
    headline: "Open War",
    text: `${top.playerAName} and ${top.playerBName} are locked in open war — ${pluralize(top.tilesContested24h, "tile")} changed hands today.`,
    significance: normalizeSignificance(top.tilesContested24h, SIGNIFICANCE_SCALE.tileCount),
    players: [top.playerAName, top.playerBName]
  }, [top.playerA, top.playerB]);
};

// When the day's heaviest defeat happened inside the day's biggest war, the
// two were read as separate headlines ("Alden lost 475 tiles" then "Alden and
// Freja are at war — 476 tiles changed hands") -- one story told twice, and
// dedupeByPlayerSet can't catch it because the war names a new player. Fold
// the loss into the war headline instead, so it reads as one escalating
// story with a clear loser.
//
// The net loss is the loser's total from every front, so the fold only happens
// when this war is big enough to account for at least half of it --
// otherwise a 3-tile skirmish with Freja would be blamed for 470 tiles lost
// to Bjorn, and inherit the defeat's ranking.
const WAR_SHARE_OF_LOSS_TO_MERGE = 0.5;
const mergeDefeatIntoWar = (
  war: DailyStoryEvent | undefined,
  defeat: DailyStoryEvent | undefined,
  swing: DailyStoryInput["biggestSwing24h"],
  wars: DailyStoryInput["wars"],
  territoryMomentum: DailyStoryInput["territoryMomentum"]
): { events: DailyStoryEvent[]; folded: boolean } => {
  const topWarTiles = Math.max(0, ...wars.map((entry) => entry.tilesContested24h));
  // Judged against the net loss the defeat story reports, not the gross.
  const net = netTilesLostOf(swing, territoryMomentum) ?? 0;
  const warExplainsLoss = !!swing && net > 0 && topWarTiles >= net * WAR_SHARE_OF_LOSS_TO_MERGE;
  if (!war || !defeat || !swing || !warExplainsLoss || !war.participantIds.includes(swing.playerId)) {
    return { events: [war, defeat].filter((event): event is DailyStoryEvent => event !== undefined), folded: false };
  }
  const text =
    `${war.text} ${swing.playerName} is bleeding worst, down ${netLossPhrase(swing, net, territoryMomentum)}, more than any empire.` +
    lossDetailSentence(swing, net);
  return { events: [story({ ...war, text, significance: Math.max(war.significance, defeat.significance) }, war.participantIds)], folded: true };
};

// Only a bond sworn inside the last day is news. `alliances` is every bond
// still standing, so picking its newest repeated the same oath in every
// digest until someone else swore one (owner, 2026-12-10: "Fealty Sworn is
// the same every day").
const ALLIANCE_NEWS_WINDOW_MS = 24 * 60 * 60_000;

const buildAllianceFormed = (
  alliances: DailyStoryInput["alliances"],
  nameFor: PlayerNameResolver,
  now: number
): DailyStoryEvent | undefined => {
  const sworn = alliances.filter((alliance) => alliance.since > now - ALLIANCE_NEWS_WINDOW_MS);
  if (sworn.length === 0) return undefined;
  const newest = [...sworn].sort((a, b) => b.since - a.since)[0];
  if (!newest) return undefined;
  const playerA = nameFor(newest.playerA);
  const playerB = nameFor(newest.playerB);
  // Every bond is fealty: the sworn House kneels to its liege. A legacy bond not yet given a liege reads as an oath.
  const liegeIsA = newest.liege === newest.playerA;
  const text = newest.liege === newest.playerA || newest.liege === newest.playerB
    ? `${liegeIsA ? playerB : playerA} has sworn fealty to ${liegeIsA ? playerA : playerB}.`
    : `${playerA} and ${playerB} are bound by oath.`;
  return story({
    type: "ALLIANCE_FORMED",
    headline: "Fealty Sworn",
    text,
    // Fixed weight, not tile-count-derived — an oath of fealty is dramatic
    // regardless of either empire's current size.
    significance: FIXED_SIGNIFICANCE.allianceFormed,
    players: [playerA, playerB]
  }, [newest.playerA, newest.playerB]);
};

const buildAllianceBroken = (
  breaks: DailyStoryInput["allianceBreaks"],
  nameFor: PlayerNameResolver
): DailyStoryEvent | undefined => {
  if (breaks.length === 0) return undefined;
  const newest = [...breaks].sort((a, b) => b.brokenAt - a.brokenAt)[0];
  if (!newest) return undefined;
  const playerA = nameFor(newest.playerA);
  const playerB = nameFor(newest.playerB);
  const brokenBy = nameFor(newest.brokenBy);
  const betrayed = nameFor(newest.brokenBy === newest.playerA ? newest.playerB : newest.playerA);
  return story({
    type: "ALLIANCE_BROKEN",
    headline: "Oath Broken",
    text: `${brokenBy} has broken their oath of fealty with ${betrayed}.`,
    significance: FIXED_SIGNIFICANCE.allianceBroken,
    players: [playerA, playerB]
  }, [newest.playerA, newest.playerB, newest.brokenBy]);
};

const buildFastestExpansion = (momentum: DailyStoryInput["territoryMomentum"]): DailyStoryEvent | undefined => {
  if (momentum.length === 0) return undefined;
  const top = [...momentum].sort((a, b) => b.net24h - a.net24h)[0];
  if (!top || top.net24h <= 0) return undefined;
  return story({
    type: "FASTEST_EXPANSION",
    headline: "Fastest Expansion",
    text: `${top.playerName} grew faster than any empire today — a net ${pluralize(top.net24h, "tile")} gained.`,
    significance: normalizeSignificance(top.net24h, SIGNIFICANCE_SCALE.tileCount),
    players: [top.playerName]
  }, [top.playerId]);
};

const buildStrongestEmpire = (powerScore: DailyStoryInput["powerScore"]): DailyStoryEvent | undefined => {
  const leader = powerScore[0];
  if (!leader) return undefined;
  return story({
    type: "STRONGEST_EMPIRE",
    headline: "Standing",
    text: `${leader.name} still holds the strongest empire in the realm — ${pluralize(leader.tiles, "tile")}, score ${formatCount(leader.score)}.`,
    // Fixed low weight — this is a standing, not news; it should rarely
    // outrank an actual event of the day.
    significance: FIXED_SIGNIFICANCE.strongestEmpire,
    players: [leader.name]
  }, [leader.id]);
};

// Collapses events that are really the same story told twice: once a player
// pair has anchored a higher-ranked event (say, Open War between A and B),
// a later, lower-ranked event about a subset of the same players that doesn't
// name a place (Heaviest Defeat for A alone, Standing for A) adds nothing
// a reader hasn't already been told, so it's dropped rather than padding the
// digest with the same border conflict narrated four different ways.
// Deliberately a SUBSET check, not an overlap check: an event introducing
// even one new name (e.g. a three-way situation) still earns its place.
//
// An event whose TEXT names a tile (Fiercest Fighting) is never dropped by
// this even when its players are already fully covered: naming a specific
// tile is itself new information about an already-known rivalry (WHERE
// they're fighting, not just THAT they're fighting), not a repeat of it. It
// still contributes its players to `covered` so a later event about the same
// pair is still correctly dropped. Keyed on type, not on x/y: other stories
// now carry coordinates for the clip recorder (daily-story-location.ts)
// without saying where, and that metadata must not change which are told.
const PLACE_NAMED_TYPES: ReadonlySet<DailyStoryEventType> = new Set<DailyStoryEventType>(["FIERCEST_FIGHTING"]);

const dedupeByPlayerSet = (events: readonly DailyStoryEvent[]): DailyStoryEvent[] => {
  const covered = new Set<string>();
  const kept: DailyStoryEvent[] = [];
  for (const event of events) {
    const namesPlace = PLACE_NAMED_TYPES.has(event.type);
    const alreadyTold = !namesPlace && event.participantIds.length > 0 && event.participantIds.every((playerId) => covered.has(playerId));
    if (!alreadyTold) kept.push(event);
    for (const player of event.participantIds) covered.add(player);
  }
  return kept;
};

/** Builds the day's narrated highlights, ranked most-significant first. */
export const buildDailyStory = (input: DailyStoryInput, nameFor: PlayerNameResolver): DailyStoryEvent[] => {
  const heaviestLoserId = netTilesLostOf(input.biggestSwing24h, input.territoryMomentum) === undefined ? undefined : input.biggestSwing24h?.playerId;
  const hotspots = input.frontlineHotspots;
  const toughestTarget = locateStory(buildToughestTarget(input.toughestTarget24h, input.territoryMomentum, heaviestLoserId), hotspots);
  // Located before the fold, so a defeat folded into the war keeps the war's place.
  const warAndDefeat = mergeDefeatIntoWar(
    locateStory(buildOpenWar(input.wars), hotspots),
    locateStory(buildBiggestDefeat(input.biggestSwing24h, input.territoryMomentum), hotspots),
    input.biggestSwing24h,
    input.wars,
    input.territoryMomentum
  );
  // Once the war line reports the heaviest loser's losses, an "Under Siege"
  // story about that same player would tell them twice (and, being a subset
  // of the war's players, dedupe can only drop it if it ranks lower). Without
  // a fold, Heaviest Defeat and Under Siege are both single-player stories
  // and dedupeByPlayerSet keeps just the higher-ranked one.
  const siegeRepeatsDefeat = warAndDefeat.folded && toughestTarget?.headline === "Under Siege" && toughestTarget.participantIds[0] === heaviestLoserId;
  const events = [
    buildWorldbreakerShot(input.worldbreakerStrikes, input.now, nameFor),
    ...warAndDefeat.events,
    buildFiercestFighting(input.frontlineHotspots),
    locateStory(buildFiercestAttacker(input.fiercestAttacker24h, input.territoryMomentum), hotspots),
    buildMilitaryBuildup(input.topMilitaryBuilder24h),
    siegeRepeatsDefeat ? undefined : toughestTarget,
    buildAllianceFormed(input.alliances, nameFor, input.now),
    locateStory(buildAllianceBroken(input.allianceBreaks, nameFor), hotspots),
    buildFastestExpansion(input.territoryMomentum),
    buildEconomyBoom(input.growth),
    buildManpowerSurge(input.growth),
    buildStrongestEmpire(input.powerScore)
  ].filter((event): event is DailyStoryEvent => event !== undefined);

  return dedupeByPlayerSet(events.sort((a, b) => b.significance - a.significance));
};
