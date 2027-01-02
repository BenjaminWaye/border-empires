// What makes one plan for an attack better than another, with the same regiments (owner 2026-12-31: training, placing and
// planning them should be fun by itself). Two rules, both read by the sim, the attack preview and the client:
//
// - Flank. Another of your flags with a regiment on it, within REGIMENT_GARRISON_RADIUS_TILES of the target and on
//   another side of it than the attack comes from, makes the attack hit REGIMENT_FLANK_MULT as hard. "Another side"
//   is at least a right angle seen from the target, so two flags side by side give nothing.
// - Rank. A regiment that wins battles keeps the count (`wins`) and becomes a Veteran, then Elite: its soldiers count
//   for more, in attack and defence. It loses it only by being destroyed. The soldiers learn nothing: what improves is
//   the Mothership's routine for that formation (docs/lore/galactic-lore.md §14).
import { WORLD_HEIGHT, WORLD_WIDTH } from "../config.js";
import { wrappedChebyshevDistance } from "../math/math.js";
import type { FlagRegiment } from "./flag-regiments.js";
import { REGIMENT_GARRISON_RADIUS_TILES } from "./regiment-battle.js";

export const REGIMENT_FLANK_MULT = 1.25;

export type RegimentRank = { name: "Recruit" | "Veteran" | "Elite"; wins: number; mult: number };

/** Lowest first. `wins`: battles won to reach it; `mult`: what each soldier counts for. */
export const REGIMENT_RANKS: readonly [RegimentRank, ...RegimentRank[]] = [
  { name: "Recruit", wins: 0, mult: 1 },
  { name: "Veteran", wins: 3, mult: 1.1 },
  { name: "Elite", wins: 8, mult: 1.2 }
];

export const regimentRank = (wins: number | undefined): RegimentRank =>
  REGIMENT_RANKS.reduce((best, rank) => ((wins ?? 0) >= rank.wins ? rank : best), REGIMENT_RANKS[0]);

/** Battles still to win for the next rank; undefined at the top. */
export const winsToNextRank = (wins: number | undefined): { rank: RegimentRank; wins: number } | undefined => {
  const next = REGIMENT_RANKS.find((rank) => rank.wins > (wins ?? 0));
  return next ? { rank: next, wins: next.wins - (wins ?? 0) } : undefined;
};

/** What the ranks of the regiments sent are worth together, by strength; manpower in no regiment counts as recruits. */
export const regimentRanksMult = (sent: readonly { size: number; wins?: number | undefined }[], committed: number): number => {
  const total = Math.max(committed, sent.reduce((sum, regiment) => sum + regiment.size, 0));
  if (total <= 0) return 1;
  const extra = sent.reduce((sum, regiment) => sum + regiment.size * (regimentRank(regiment.wins).mult - 1), 0);
  return Math.round((1 + extra / total) * 1000) / 1000;
};

type Point = { x: number; y: number };
/** A House's flag with regiments on it: where it stands and each one's strength and battles won. */
export type RegimentFlagFacts = Point & { regiments: Array<{ size: number; wins: number }> };

/** The short way from `from` to `to` on the wrapped map. */
const step = (from: number, to: number, size: number): number => {
  const raw = (((to - from) % size) + size) % size;
  return raw > size / 2 ? raw - size : raw;
};

/** At least a right angle between the two, seen from the target. */
const onAnotherSide = (target: Point, a: Point, b: Point): boolean =>
  step(target.x, a.x, WORLD_WIDTH) * step(target.x, b.x, WORLD_WIDTH) + step(target.y, a.y, WORLD_HEIGHT) * step(target.y, b.y, WORLD_HEIGHT) <= 0;

/** The flag the attack is taken to come from: the one nearest its launch tile, if any stands near. */
export const attackingFlag = <T extends Point>(launch: Point, flags: readonly T[]): T | undefined => {
  let best: { flag: T; distance: number } | undefined;
  for (const flag of flags) {
    const distance = wrappedChebyshevDistance(launch.x, launch.y, flag.x, flag.y);
    if (distance <= REGIMENT_GARRISON_RADIUS_TILES && (!best || distance < best.distance)) best = { flag, distance };
  }
  return best?.flag;
};

/** The flag that flanks an attack launched from `launch` at `target`; undefined when none does. `flags`: the attacker's, with regiments. */
export const flankingFlag = <T extends Point>(launch: Point, target: Point, flags: readonly T[]): T | undefined => {
  const attacking = attackingFlag(launch, flags);
  return flags.find(
    (flag) =>
      flag !== attacking &&
      wrappedChebyshevDistance(flag.x, flag.y, target.x, target.y) <= REGIMENT_GARRISON_RADIUS_TILES &&
      onAnotherSide(target, launch, flag)
  );
};

/** One more battle won for each of `regiments` named by `ids`. */
export const withBattleWon = <T extends Pick<FlagRegiment, "id" | "wins">>(regiments: readonly T[], ids: ReadonlySet<string>): T[] =>
  regiments.map((regiment) => (ids.has(regiment.id) ? { ...regiment, wins: (regiment.wins ?? 0) + 1 } : regiment));

/** The number a House's next regiment goes by: "3rd Regiment". */
export const nextRegimentNumber = (regiments: readonly { no?: number | undefined }[]): number =>
  regiments.reduce((highest, regiment) => Math.max(highest, regiment.no ?? 0), 0) + 1;

/** "1st", "2nd", "11th". */
export const ordinal = (n: number): string => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
};

/**
 * On a march an army keeps together: a regiment worn down by the land it took walked home one tile from the camp, and
 * the two left stood waiting for a third until both were destroyed (six-player playtest 2027-01-01, pt-oldphone). Only
 * one worn below this leaves to recover. The march card counts them too. At a House's land it was 50 until 2027-01-02: the
 * last tile before a town wore one of three to 49.8, it left, and the other two lost at 82% what all three would have
 * fought at 94% (six-player playtest, round 16, pt-warlord).
 */
export const MARCH_REGIMENT_REST_BELOW = 30;
