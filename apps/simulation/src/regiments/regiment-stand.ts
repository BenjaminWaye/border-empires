// An army holds the tile it stands on with all it has against Insurgents (standing regiments, staging only).
// Their attacks are one roll with no commitment of their own, so nothing matched the men standing there: two full
// regiments a tile from a camp, sent by the guide, were wiped out on a coin flip before they had struck
// (six-player playtest 2027-01-01, pt-grandparent). Rivals fight a battle against the same men instead
// (regiment-battle-attack.ts), so this is only for Insurgents.
import { flagRegimentsTotal, shieldDefenseMultiplier } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";

/** What the odds of an Insurgent attack are divided by; 1 when no army of the tile's House stands there. */
export const regimentStandMultiplier = (attackerId: string, target: DomainTileState | undefined, base: number): number => {
  const muster = target?.muster;
  if (!attackerId.startsWith("barbarian") || !muster || muster.ownerId !== target?.ownerId || !muster.regiments?.length) return 1;
  return shieldDefenseMultiplier(flagRegimentsTotal(muster.regiments), base);
};
