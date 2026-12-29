import { CONNECTED_TOWN_COIN_STEPS, connectedTownCoinBonus, type DomainPlayer } from "@border-empires/game-domain";
import { additiveEffectForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";

// The ladder itself is in game-domain, shared with the client's build preview; each step is raised by
// connectedTownStepBonusAdd. Split out of economy-network.ts so that oversized module can keep shrinking.
export { CONNECTED_TOWN_COIN_STEPS };

export const connectedTownBonusForPlayer = (
  connectedTownCount: number,
  player: Pick<DomainPlayer, "techIds" | "domainIds">
): number => connectedTownCount > 0 ? connectedTownCoinBonus(connectedTownCount, additiveEffectForPlayer(player, "connectedTownStepBonusAdd")) : 0;
