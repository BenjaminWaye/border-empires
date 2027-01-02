// Plunder on capturing garrisoned land, moved out of runtime-combat-support.ts (at its 500-line cap) unchanged.
import { BARBARIAN_CAPTURE_PLUNDER_GOLD } from "@border-empires/shared";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { StrategicResourceKey } from "./runtime-types.js";

export { BARBARIAN_CAPTURE_PLUNDER_GOLD };

// Plunder is gold-only by design (see AGENTS.md-adjacent design discussion): capturing a
// resource tile does not steal strategic resources, only a share of the defender's gold.
// `strategic` stays empty here — it used to be seeded with a hardcoded `{ FOOD: 1 }` for
// FARM/FISH tiles that was never actually transferred to the attacker, which made the
// client display a fake "plundered 1 FOOD" that had no effect on either player's stockpile.
export const previewSettledCapturePlunder = (input: {
  defender: DomainPlayer;
  defenderTileCountBeforeCapture: number;
  target: DomainTileState;
}): { gold: number; share: number; defenderGoldLoss: number; strategic: Partial<Record<StrategicResourceKey, number>> } => {
  const strategic: Partial<Record<StrategicResourceKey, number>> = {};

  if (input.defender.id === "barbarian-1") {
    return { gold: BARBARIAN_CAPTURE_PLUNDER_GOLD, share: 0, defenderGoldLoss: BARBARIAN_CAPTURE_PLUNDER_GOLD, strategic };
  }

  const share = 1 / Math.max(1, input.defenderTileCountBeforeCapture);
  const defenderGoldShare = Math.max(0, input.defender.points * share);
  const storedYieldGold = input.target.town ? 1 : 0;
  const gold = Math.round((defenderGoldShare + storedYieldGold) * 100) / 100;
  return { gold, share, defenderGoldLoss: defenderGoldShare, strategic };
};

export const applySettledCapturePlunder = (input: {
  attacker: DomainPlayer;
  defender: DomainPlayer;
  gold: number;
  defenderGoldLoss: number;
}): void => {
  if (input.gold <= 0) return;
  input.defender.points = Math.max(0, input.defender.points - input.defenderGoldLoss);
  input.attacker.points += input.gold;
};
