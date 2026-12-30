import type { DomainPlayer } from "@border-empires/game-domain";
import { AMBARIC_TRANSFORMER_TECH_ID, TECHS_THAT_ALSO_UNLOCK_AMBARIC_TRANSFORMER } from "@border-empires/shared";

// The set lives in shared (tech-ambaric-transformer.ts): the client prices the next Manifest with it.
//
// Split out of tech-domain-bridge.ts (already over the repo's 500-line soft
// cap) so this addition doesn't grow that file further -- see
// scripts/check-file-line-limits.mjs.

/**
 * Researching any tech in TECHS_THAT_ALSO_UNLOCK_AMBARIC_TRANSFORMER also grants
 * "plastics" for free, so the tower becomes buildable the moment a player
 * commits to any one of the structures that depends on its power -- no
 * separate research needed.
 */
export function grantAmbaricTransformerUnlockIfLinked(player: Pick<DomainPlayer, "techIds">, techId: string): void {
  if (TECHS_THAT_ALSO_UNLOCK_AMBARIC_TRANSFORMER.has(techId)) player.techIds.add(AMBARIC_TRANSFORMER_TECH_ID);
}
