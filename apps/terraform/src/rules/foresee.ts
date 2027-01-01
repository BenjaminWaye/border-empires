// What tonight is likely to bring, found by playing the day out on a copy with other dice.
import { playRivals } from "./ai.js";
import { endDay } from "./engine.js";
import { scoreOf } from "./score.js";
import type { Game, Score } from "./types.js";

/** Different dice from the real night, so this is a fair guess and never a peek. */
const OTHER_DICE = 0x5bd1e995;
/** The last day is worth a closer look: its totals decide the contest. */
const RUNS = { day: 1, last: 3 };

const playOut = (game: Game, run: number): readonly Partial<Score>[] => {
  const copy = structuredClone(game);
  copy.rng = (copy.rng ^ Math.imul(OTHER_DICE, run + 1)) | 0;
  const before = copy.houses.map((house) => scoreOf(copy, house));
  playRivals(copy);
  endDay(copy);
  return copy.houses.map((house, i) => { const now = scoreOf(copy, house); return Object.fromEntries((Object.keys(now) as (keyof Score)[]).map((key) => [key, now[key] - (before[i]?.[key] ?? 0)])); });
};

type Gains = readonly { readonly total: number; readonly parts: Partial<Score> }[];
let known: { readonly key: string; readonly gains: Gains } | undefined;
/** What each House is likely to make by tomorrow morning and through what, asked once a day. Everything it uses is open to all. */
export const foreseen = (game: Game): Gains => {
  // The morning's scores are part of the key, so a planet played again is read again.
  const key = [game.seed, game.day, game.lastDay, ...game.dawn.map(({ total }) => total)].join(":");
  if (known?.key === key) return known.gains;
  const runs = Array.from({ length: game.lastDay ? RUNS.last : RUNS.day }, (_, run) => playOut(game, run));
  const gains = game.houses.map((_, id) => ({ total: Math.round(runs.reduce((sum, run) => sum + (run[id]?.total ?? 0), 0) / runs.length), parts: runs[0]?.[id] ?? {} }));
  known = { key, gains };
  return gains;
};
/** Just the points. */
export const tonight = (game: Game): readonly number[] => foreseen(game).map(({ total }) => total);
