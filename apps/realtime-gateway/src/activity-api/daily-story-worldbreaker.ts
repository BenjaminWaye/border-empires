// The "Worldbreaker Shot" daily-story headline: a Sovereign Siege Engine
// fired on a rival during the last digest day, and what the blast cost --
// lives, towns, buildings.
//
// Owner, 2026-12-21: the digest "says nothing about my world engine strike,
// the amount of lives lost, buildings destroyed". The sim's activity
// dashboard never saw strikes, so the story had nothing to tell. The gateway
// already logs every shot for the in-game history
// (sovereign-siege-engine-strike-store.ts); this reads that log.
//
// Only one shot can be fired per 24h: the engine is a monument (one per
// season, monument-uniqueness.ts) with a 24h cooldown. So a digest day holds
// one real shot, and the story tells one. A second record in the same day is
// not a second shot: the log is written as the engine charges, and a sim
// restart inside the charge loses that shot without spending the cooldown,
// so it is fired again. The latest record is the one that landed.
import type { DailyStoryEvent } from "@border-empires/game-domain";

import { lastDigestDay } from "./daily-story-digest-day.js";
import { FIXED_SIGNIFICANCE } from "./daily-story-significance.js";
import { formatCount, pluralize, story } from "./daily-story-text.js";

/** The slice of a logged strike (SovereignSiegeEngineStrikeRecord) the story reads. */
export type WorldbreakerStrikeInput = {
  occurredAt: number;
  casterId?: string;
  casterName: string;
  targetX: number;
  targetY: number;
  townName: string;
  populationLost: number;
  targetOwnerId?: string;
  targetOwnerName: string;
  townDestroyed?: boolean;
  townsDestroyed?: number;
  structuresDestroyed?: number;
};

type PlayerNameResolver = (playerId: string) => string;

const townsErased = (strike: WorldbreakerStrikeInput): number => strike.townsDestroyed ?? (strike.townDestroyed ? 1 : 0);

const lives = (count: number): string => `${formatCount(Math.round(count))} ${Math.round(count) === 1 ? "life" : "lives"}`;

/** "a, b and c". */
const joinClauses = (clauses: readonly string[]): string =>
  clauses.length <= 1 ? (clauses[0] ?? "") : `${clauses.slice(0, -1).join(", ")} and ${clauses[clauses.length - 1]}`;

// What the shot did. Old log entries carry no building count: say nothing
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

// The log keeps the sim's name at the time of the shot; the rest of the
// digest shows profile display names (nameFor). Prefer those when the id is known.
const displayName = (playerId: string | undefined, logged: string, nameFor: PlayerNameResolver): string => {
  if (!playerId) return logged;
  const resolved = nameFor(playerId);
  return resolved === playerId ? logged : resolved;
};

const describeShot = (strike: WorldbreakerStrikeInput, caster: string, target: string, place: string): string => {
  const toll = tollClauses(strike);
  const town = strike.townName && townsErased(strike) === 0 ? ` town of ${strike.townName}` : " land";
  const outcome = toll.length > 0 ? ` The blast ${joinClauses(toll)}.` : strike.structuresDestroyed === 0 ? " The blast found nothing to destroy." : "";
  return `${caster} fired the Worldbreaker Shot into ${target}'s${town}${place}.${outcome}`;
};

export const buildWorldbreakerShot = (
  strikes: readonly WorldbreakerStrikeInput[] | undefined,
  now: number,
  nameFor: PlayerNameResolver
): DailyStoryEvent | undefined => {
  const day = lastDigestDay(now);
  const shot = (strikes ?? [])
    .filter((strike) => strike.occurredAt >= day.start && strike.occurredAt < day.end)
    .sort((a, b) => b.occurredAt - a.occurredAt)[0];
  if (!shot) return undefined;
  const caster = displayName(shot.casterId, shot.casterName, nameFor);
  const target = displayName(shot.targetOwnerId, shot.targetOwnerName, nameFor);
  const destroyedSomething = tollClauses(shot).length > 0;
  const event = story(
    {
      type: "WORLDBREAKER_SHOT",
      headline: "Worldbreaker Shot",
      text: describeShot(shot, caster, target, ` at (${shot.targetX}, ${shot.targetY})`),
      significance: destroyedSomething ? FIXED_SIGNIFICANCE.worldbreakerShot : FIXED_SIGNIFICANCE.worldbreakerShotNoToll,
      players: [caster, target]
    },
    // Left empty on purpose: dedupeByPlayerSet would otherwise drop the
    // victim's own defeat story as a repeat of the shot.
    [],
    describeShot(shot, caster, target, "")
  );
  event.x = shot.targetX;
  event.y = shot.targetY;
  return event;
};
