// One win chance per attack, from one calculation: the server's ATTACK_PREVIEW for that target, scaled to the
// commitment by the commit-odds ladder (client-attack-preview-logic.ts). The tile's Odds fact, the Launch Attack
// sheet, the region / multi-tile sheet and the Attack Connected Region row all read it from here.
//
// A multi-tile attack is as risky as its weakest fight, so those screens show the lowest win chance among the
// targets, and which tile it is (2026-11-28 playtest: the tapped frontier tile read 100% while the region's dock
// was 37%, the dock's attack failed and cost the launch tile). Each target needs its own preview; the targets
// being shown are registered here so the preview keepalive (client-attack-preview-keepalive-ticker.ts) fetches
// and refreshes them.
import { previewBaseWinChanceForTarget, winChanceAtCommit } from "../client-queue-logic/client-attack-preview-logic.js";
import { CERTAIN_WIN_CHANCE, targetCanHoldOut } from "../client-launch-tile-risk/client-launch-tile-risk.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

type OddsDeps = {
  keyFor: (x: number, y: number) => string;
  pickOriginForTarget: (x: number, y: number) => Tile | undefined;
};

/**
 * Win chance attacking `to` with `commitManpower` (the floor when undefined); undefined until its preview lands.
 * With `sticky`, the last base seen for each tile is kept, so an open sheet doesn't blank while a refresh is in
 * flight (the preview cache lives 5s).
 */
export const attackOddsAtCommit = (
  state: ClientState, to: Tile, commitManpower: number | undefined, deps: OddsDeps, sticky?: Map<string, number>
): number | undefined => {
  const key = deps.keyFor(to.x, to.y);
  const fresh = previewBaseWinChanceForTarget(state, to, deps);
  if (fresh !== undefined) sticky?.set(key, fresh);
  const base = fresh ?? sticky?.get(key);
  if (base === undefined) return undefined;
  return commitManpower === undefined ? base : winChanceAtCommit(state, to, base, commitManpower);
};

export type WeakestOdds = {
  /** The target least likely to fall, among those with odds. */
  weakest?: { tile: Tile; winChance: number };
  /** Targets whose odds have not arrived yet. */
  pending: number;
};

/** The lowest win chance across `targets`, each at its own commitment (`commitFor`; undefined = the floor). */
export const weakestAttackOdds = (
  state: ClientState,
  targets: readonly Tile[],
  commitFor: (tile: Tile) => number | undefined,
  deps: OddsDeps,
  sticky?: Map<string, number>
): WeakestOdds => {
  let weakest: WeakestOdds["weakest"];
  let pending = 0;
  for (const tile of targets) {
    const winChance = attackOddsAtCommit(state, tile, commitFor(tile), deps, sticky);
    if (winChance === undefined) pending += 1;
    else if (!weakest || winChance < weakest.winChance) weakest = { tile, winChance };
  }
  return weakest ? { weakest, pending } : { pending };
};

/**
 * True when one of `targets` can be beaten back: a known win chance below certain, or, while its odds load, a
 * target that isn't plain frontier (undefended frontier is a guaranteed capture, so it can't fail).
 */
export const attackMayFail = (state: ClientState, targets: readonly Tile[], deps: OddsDeps): boolean =>
  targets.some((tile) => {
    const winChance = attackOddsAtCommit(state, tile, undefined, deps);
    return winChance === undefined ? targetCanHoldOut(tile) : winChance < CERTAIN_WIN_CHANCE;
  });

const pct = (chance: number): string => `${Math.round(chance * 100)}%`;

/**
 * "Lowest win 37% at (556, 301)"; "" with nothing to show. With odds missing it leads with how many, and says "so far":
 * "Lowest win 100% · 2 more loading" hid the two hard tiles, at 32% and 25% (fast playtest run 12, pt-predator).
 */
export const weakestOddsText = (odds: WeakestOdds): string => {
  if (!odds.weakest) return odds.pending > 0 ? "Calculating win chance..." : "";
  const { tile, winChance } = odds.weakest;
  const at = `${pct(winChance)} at (${tile.x}, ${tile.y})`;
  if (odds.pending > 0) return `${odds.pending} ${odds.pending === 1 ? "tile" : "tiles"} not known yet · lowest win so far ${at}`;
  return `Lowest win ${at}`;
};

/** At most this many targets of one attack are kept fresh at once, so a big region can't flood the gateway. */
export const ODDS_WATCH_CAP = 8;

let watch: { anchorKey: string; keys: string[] } | undefined;

/** Keep the odds of `keys` fresh while the menu or sheet for `anchorKey` is open (replaces any earlier set). */
export const watchAttackOdds = (anchorKey: string, keys: readonly string[]): void => {
  watch = { anchorKey, keys: keys.slice(0, ODDS_WATCH_CAP) };
};

/** The extra targets to keep fresh while `anchorKey`'s menu or sheet is open. */
export const attackOddsWatchKeys = (anchorKey: string | undefined): readonly string[] =>
  anchorKey && watch?.anchorKey === anchorKey ? watch.keys : [];

/** Test-only. */
export const resetAttackOddsWatchForTests = (): void => {
  watch = undefined;
};
