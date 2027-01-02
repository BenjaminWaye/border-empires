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
import { regimentBattleWinChanceAt } from "../client-regiments/client-regiments-battle-odds.js";
import { campRegimentCommit, isRegimentCampTarget, regimentAttackRatio, regimentSizedAttackTarget } from "../client-regiments/client-regiments-attack-sheet.js";
import { attackFloorForPlayer } from "../client-attack-commit/client-attack-floor.js";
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
  // With regiments on, garrisoned land is fought as a battle: its own odds at the effort's ratio, not the single roll.
  const inRegiments = regimentSizedAttackTarget(state.me, to);
  const floor = attackFloorForPlayer(state, to);
  if (inRegiments && !isRegimentCampTarget(to)) return regimentBattleWinChanceAt(key, regimentAttackRatio(commitManpower ?? floor, floor));
  const fresh = previewBaseWinChanceForTarget(state, to, deps);
  if (fresh !== undefined) sticky?.set(key, fresh);
  const base = fresh ?? sticky?.get(key);
  if (base === undefined) return undefined;
  if (inRegiments) return winChanceAtCommit(state, to, base, campRegimentCommit(floor, regimentAttackRatio(commitManpower ?? floor, floor)));
  return commitManpower === undefined ? base : winChanceAtCommit(state, to, base, commitManpower);
};

export type WeakestOdds = {
  /** The target least likely to fall, among those with odds. */
  weakest?: { tile: Tile; winChance: number };
  /** Targets that could hold out and whose odds have not arrived yet; plain frontier is taken for certain, odds or none. */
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
    if (winChance === undefined) {
      if (targetCanHoldOut(tile) || regimentSizedAttackTarget(state.me, tile)) pending += 1;
    }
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

/** How long each batch of a bigger attack's targets is kept fresh before the next one's turn. */
export const ODDS_WATCH_TURN_MS = 1_500;

let watch: { anchorKey: string; keys: readonly string[]; lastBase: Map<string, number> } | undefined;

/** Keep the odds of `keys` fresh while the menu or sheet for `anchorKey` is open (replaces any earlier set). */
export const watchAttackOdds = (anchorKey: string, keys: readonly string[]): void => {
  watch = { anchorKey, keys, lastBase: watch?.anchorKey === anchorKey ? watch.lastBase : new Map() };
};

/** The last odds seen for each target watched for `anchorKey`: bounded by its targets, gone with the next watch. */
export const watchedOddsBase = (anchorKey: string): Map<string, number> | undefined => (watch?.anchorKey === anchorKey ? watch.lastBase : undefined);

/**
 * The extra targets to keep fresh now while `anchorKey`'s menu or sheet is open: at most ODDS_WATCH_CAP, a bigger
 * attack's taking turns. Only the first ones were ever asked for, so "47 more loading" never ended (playtest 2026-12-29).
 */
export const attackOddsWatchKeys = (anchorKey: string | undefined, nowMs = Date.now()): readonly string[] => {
  if (!anchorKey || watch?.anchorKey !== anchorKey) return [];
  const { keys } = watch;
  if (keys.length <= ODDS_WATCH_CAP) return keys;
  const turns = Math.ceil(keys.length / ODDS_WATCH_CAP);
  const start = (Math.floor(nowMs / ODDS_WATCH_TURN_MS) % turns) * ODDS_WATCH_CAP;
  return keys.slice(start, start + ODDS_WATCH_CAP);
};

/** Test-only. */
export const resetAttackOddsWatchForTests = (): void => {
  watch = undefined;
};
