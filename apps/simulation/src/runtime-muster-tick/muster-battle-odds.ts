// Which targets an ADVANCE or Hold the border flag passes over for their odds.
//  - An AI House's flag: rival tiles it would most likely lose to (isPoorOddsAttack), and battles that take more of
//    its manpower than it stakes on one (aiBattleTooStrong).
//  - A human's flag, with regiments on: a battle between regiments it would win less than half the time
//    (FLAG_MIN_BATTLE_ODDS, or 35% on Light effort, owner 2026-12-27; a Light flag threw regiments at a guarded town at 3% until it was
//    empty). It takes the next target its orders allow, and with none it waits and says so. An Insurgent camp
//    is no battle, so it is attacked as before. Marches and the player's
//    own attacks go ahead at any odds.
import type { DomainTileState } from "@border-empires/game-domain";
import { flagMinBattleOdds } from "@border-empires/shared";
import { countPoorOddsFlagTargetSkipped, isPoorOddsAttack, type AttackOddsFor } from "../ai-attack-odds/ai-attack-odds-runtime.js";
import { ADVANCE_EMPTY_COOLDOWN_MS, syncMusterStatus } from "./muster-auto-fire-shared.js";
import { aiBattleTooStrong, flagEffortRatio, regimentSizingActive, regimentTileNeed } from "./muster-regiment-sizing.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";

type FlagAttack = Parameters<AttackOddsFor>[0];

let lowOddsWaits = 0;

/** The scan's odds test for this flag's owner; undefined when it weighs none. */
export const flagPoorOdds = (input: MusterTickInput, musterTile: DomainTileState, playerId: string, manpowerCap: number): ((attack: FlagAttack) => boolean) | undefined => {
  const isAi = input.players.get(playerId)?.isAi === true;
  if (!isAi && !regimentSizingActive(input, playerId)) return undefined;
  const odds = input.attackOddsForPlayer?.(playerId);
  if (!odds) return undefined;
  if (!isAi) {
    const minOdds = flagMinBattleOdds(flagEffortRatio(input, musterTile, playerId));
    return (attack) => regimentTileNeed(input, attack.enemy, playerId, 1).defenders !== undefined && odds(attack) < minOdds;
  }
  return (attack) => {
    if (!aiBattleTooStrong(input, playerId, attack.enemy, attack.manpower, manpowerCap) && !isPoorOddsAttack(odds, attack)) return false;
    countPoorOddsFlagTargetSkipped();
    return true;
  };
};

/** The flag waits: every battle in its reach is below the odds it needs. Looked at again after the usual cooldown. */
export const waitForBetterOdds = (input: MusterTickInput, musterTile: DomainTileState, originKey: string, playerId: string, oddsTooLow: { x: number; y: number }, inFlightCount: number): void => {
  lowOddsWaits += 1;
  const nextActionAt = input.nowMs + ADVANCE_EMPTY_COOLDOWN_MS;
  input.advanceCooldowns.set(originKey, nextActionAt);
  syncMusterStatus(input, musterTile, originKey, playerId, input.nowMs, { inFlight: inFlightCount > 0, inFlightCount, nextActionAt, oddsTooLow });
};

export const renderFlagLowOddsPrometheusLines = (): string[] => [
  "# TYPE sim_flag_low_odds_wait_total counter",
  `sim_flag_low_odds_wait_total ${lowOddsWaits}`
];
