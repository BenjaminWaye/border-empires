// The "Worldbreaker Shot" daily-story headline: a Sovereign Siege Engine
// fired on a rival today, and what the blast cost -- lives, towns, buildings.
//
// Owner, 2026-12-21: the digest "says nothing about my world engine strike,
// the amount of lives lost, buildings destroyed". The sim's activity
// dashboard never saw strikes, so the story had nothing to tell. The gateway
// already logs every shot for the in-game history
// (sovereign-siege-engine-strike-store.ts); this reads that log.
//
// A shot is rare (one per engine per day), every player saw and felt it land,
// and its toll is counted in millions: it leads the day unless something
// truly bigger happened.
import type { DailyStoryEvent } from "@border-empires/game-domain";

import { FIXED_SIGNIFICANCE } from "./daily-story-significance.js";
import { formatCount, pluralize, story } from "./daily-story-text.js";

/** The slice of a logged strike (SovereignSiegeEngineStrikeRecord) the story reads. */
export type WorldbreakerStrikeInput = {
  occurredAt: number;
  casterName: string;
  targetX: number;
  targetY: number;
  townName: string;
  populationLost: number;
  targetOwnerName: string;
  townDestroyed?: boolean;
  townsDestroyed?: number;
  structuresDestroyed?: number;
};

const DAY_MS = 24 * 60 * 60_000;

const townsErased = (strike: WorldbreakerStrikeInput): number => strike.townsDestroyed ?? (strike.townDestroyed ? 1 : 0);

// The shot to lead with: towns erased first, then lives, then buildings.
const severity = (a: WorldbreakerStrikeInput, b: WorldbreakerStrikeInput): number =>
  townsErased(b) - townsErased(a) ||
  b.populationLost - a.populationLost ||
  (b.structuresDestroyed ?? 0) - (a.structuresDestroyed ?? 0);

const lives = (count: number): string => `${formatCount(Math.round(count))} ${Math.round(count) === 1 ? "life" : "lives"}`;

/** "a, b and c". */
const joinClauses = (clauses: readonly string[]): string =>
  clauses.length <= 1 ? (clauses[0] ?? "") : `${clauses.slice(0, -1).join(", ")} and ${clauses[clauses.length - 1]}`;

// What one shot did. Old log entries carry no building count: say nothing
// about buildings rather than claim none fell.
const tollClauses = (strike: WorldbreakerStrikeInput): string[] => {
  const clauses: string[] = [];
  if (strike.populationLost > 0) clauses.push(`claimed ${lives(strike.populationLost)}`);
  const erased = townsErased(strike);
  if (erased === 1 && strike.townName) clauses.push(`wiped ${strike.townName} off the map`);
  else if (erased > 0) clauses.push(`wiped ${pluralize(erased, "town")} off the map`);
  const buildings = strike.structuresDestroyed ?? 0;
  if (buildings > 0) clauses.push(`destroyed ${pluralize(buildings, "building")}`);
  return clauses;
};

const targetPhrase = (strike: WorldbreakerStrikeInput): string => {
  const town = strike.townName && townsErased(strike) === 0 ? ` town of ${strike.townName}` : " land";
  return strike.targetOwnerName ? `${strike.targetOwnerName}'s${town}` : `unclaimed${town}`;
};

const describeShot = (strike: WorldbreakerStrikeInput, place: string): string => {
  const toll = tollClauses(strike);
  const outcome = toll.length > 0 ? ` The blast ${joinClauses(toll)}.` : strike.structuresDestroyed === 0 ? " The blast found nothing to destroy." : "";
  return `${strike.casterName} fired the Worldbreaker Shot into ${targetPhrase(strike)}${place}.${outcome}`;
};

// Several shots in one day: the worst is told in full, the rest summed.
const dayTotal = (strikes: readonly WorldbreakerStrikeInput[]): string => {
  if (strikes.length < 2) return "";
  const livesLost = strikes.reduce((sum, strike) => sum + strike.populationLost, 0);
  const buildings = strikes.reduce((sum, strike) => sum + (strike.structuresDestroyed ?? 0), 0);
  const towns = strikes.reduce((sum, strike) => sum + townsErased(strike), 0);
  const parts = [
    ...(livesLost > 0 ? [`${lives(livesLost)} lost`] : []),
    ...(towns > 0 ? [`${pluralize(towns, "town")} erased`] : []),
    ...(buildings > 0 ? [`${pluralize(buildings, "building")} destroyed`] : [])
  ];
  const tally = parts.length > 0 ? `: ${joinClauses(parts)}` : "";
  return ` In all, ${formatCount(strikes.length)} Worldbreaker Shots fell today${tally}.`;
};

export const buildWorldbreakerShot = (
  strikes: readonly WorldbreakerStrikeInput[] | undefined,
  now: number
): DailyStoryEvent | undefined => {
  const today = (strikes ?? []).filter((strike) => strike.occurredAt > now - DAY_MS && strike.occurredAt <= now);
  const lead = [...today].sort(severity)[0];
  if (!lead) return undefined;
  const total = dayTotal(today);
  const event = story(
    {
      type: "WORLDBREAKER_SHOT",
      headline: "Worldbreaker Shot",
      text: describeShot(lead, ` at (${lead.targetX}, ${lead.targetY})`) + total,
      significance: FIXED_SIGNIFICANCE.worldbreakerShot,
      players: [lead.casterName, ...(lead.targetOwnerName ? [lead.targetOwnerName] : [])]
    },
    // Names only: the strike log keeps no player ids, and an empty list also
    // keeps dedupeByPlayerSet from ever dropping the shot as a repeat.
    [],
    describeShot(lead, "") + total
  );
  event.x = lead.targetX;
  event.y = lead.targetY;
  return event;
};
