// Which targets an AI House's ADVANCE or Hold the border flag passes over: rival tiles it would most likely lose to
// (isPoorOddsAttack), and battles that take more of its manpower than it stakes on one (aiBattleTooStrong). A human's
// flag weighs no odds (owner 2026-12-27: "No, keep attacking"; a wait below 50% was tried and dropped the same day).
import { countPoorOddsFlagTargetSkipped, isPoorOddsAttack, type AttackOddsFor } from "../ai-attack-odds/ai-attack-odds-runtime.js";
import { aiBattleTooStrong } from "./muster-regiment-sizing.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";

/** The scan's odds test for this flag's owner; undefined when it weighs none. */
export const flagPoorOdds = (input: MusterTickInput, playerId: string, manpowerCap: number): ((attack: Parameters<AttackOddsFor>[0]) => boolean) | undefined => {
  const odds = input.players.get(playerId)?.isAi === true ? input.attackOddsForPlayer?.(playerId) : undefined;
  if (!odds) return undefined;
  return (attack) => {
    if (!aiBattleTooStrong(input, playerId, attack.enemy, attack.manpower, manpowerCap) && !isPoorOddsAttack(odds, attack)) return false;
    countPoorOddsFlagTargetSkipped();
    return true;
  };
};
