// How the player's own battles went while they were away, for the Chronicle's headline: "Your regiments won all 3
// attacks, at a cost of 105 strength." Six-player playtest 2026-12-30: pt-grandparent's regiments took a camp overnight
// and only "Took an Insurgent camp" said so; the flag's Combat reports were empty, because those are kept by the browser
// that watched the fight. The timeline has every attack, its outcome and its cost.
import type { PersonalActivityCard } from "@border-empires/game-domain";
import { roundedAmount } from "../client-activity-dashboard/client-activity-dashboard-names.js";

export type OwnBattles = { fought: number; won: number; cost: number };

/** The player's attacks on someone's land since `since`; open land is a claim, not a battle. */
export const ownBattles = (cards: readonly PersonalActivityCard[], me: string, since: number): OwnBattles =>
  cards.reduce<OwnBattles>((sum, card) => {
    if (card.occurredAt <= since) return sum;
    if (card.kind === "COMBAT" && card.attackerId === me && card.defenderId) {
      return { fought: sum.fought + 1, won: sum.won + (card.attackerWon ? 1 : 0), cost: sum.cost + card.manpowerLoss };
    }
    if (card.kind === "COMBAT_GROUP" && card.role === "ATTACKER" && card.counterpartyPlayerId) {
      return { fought: sum.fought + card.attempts, won: sum.won + card.captures, cost: sum.cost + card.manpowerLoss };
    }
    return sum;
  }, { fought: 0, won: 0, cost: 0 });

/**
 * "Attacks", not "battles": a regiment destroyed in its home or on a flag fell defending, and "won all 4 battles" stood
 * right over "2 regiments destroyed" (six-player playtest 2027-01-01, pt-warlord).
 * The headline's sentence, or undefined without an attack.
 */
export const ownBattlesLine = ({ fought, won, cost }: OwnBattles): string | undefined => {
  if (fought === 0) return undefined;
  const result = fought === 1
    ? `Your regiments ${won === 1 ? "won their attack" : "lost their attack"}`
    : won === fought ? `Your regiments won all ${fought} attacks` : `Your regiments won ${won} of ${fought} attacks`;
  const lost = roundedAmount(cost);
  return `${result}, ${lost > 0 ? `at a cost of ${lost.toLocaleString("en-US")} strength` : "without a loss"}.`;
};
