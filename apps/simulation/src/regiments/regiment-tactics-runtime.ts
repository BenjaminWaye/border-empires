// The sim's side of flanks and ranks (shared regiments/regiment-tactics.ts): where a House's regiments stand on its flags,
// and what an attack gains from them. The attack preview works the same terms out from `regimentFlagFacts`.
import type { DomainTileState } from "@border-empires/game-domain";
import {
  REGIMENT_FLANK_MULT,
  flagRegimentsSent,
  flankingFlag,
  regimentRanksMult,
  regimentsEnabled,
  type FrontierCombatModifiers,
  type RegimentFlagFacts
} from "@border-empires/shared";

type Tiles = ReadonlyMap<string, Pick<DomainTileState, "x" | "y" | "muster">>;

/** The House's flags with regiments on them: bounded by its flag limit (MUSTER_MAX_TILES). */
export const regimentFlagFacts = (tiles: Tiles, flagKeys: Iterable<string> | undefined, playerId: string): RegimentFlagFacts[] => {
  const facts: RegimentFlagFacts[] = [];
  for (const key of flagKeys ?? []) {
    const tile = tiles.get(key);
    if (tile?.muster?.ownerId !== playerId || !tile.muster.regiments?.length) continue;
    facts.push({ x: tile.x, y: tile.y, regiments: tile.muster.regiments.map(({ size, wins }) => ({ size, wins: wins ?? 0 })) });
  }
  return facts;
};

/** What an attack gains from a flag on another side of its target, and from the ranks of the regiments it sends. */
export const regimentTacticsModifiers = (input: {
  tiles: Tiles;
  flagKeys: Iterable<string> | undefined;
  attackerId: string;
  launch: { x: number; y: number };
  target: { x: number; y: number };
  /** The flag that pays for the attack, and what it commits. */
  payingFlag: Pick<DomainTileState, "muster"> | undefined;
  committed: number;
  /** Ranks count only in a battle: a camp's roll takes no notice of them. */
  battle: boolean;
}): Pick<FrontierCombatModifiers, "flankAttackMult" | "regimentRanksAttackMult"> => {
  if (!regimentsEnabled() || input.attackerId.startsWith("barbarian")) return {};
  const flags = regimentFlagFacts(input.tiles, input.flagKeys, input.attackerId);
  if (flags.length === 0) return {};
  const muster = input.payingFlag?.muster?.ownerId === input.attackerId ? input.payingFlag.muster : undefined;
  const ranks = input.battle && muster ? regimentRanksMult(flagRegimentsSent(muster.regiments, muster.amount, input.committed), input.committed) : 1;
  return {
    ...(flankingFlag(input.launch, input.target, flags) ? { flankAttackMult: REGIMENT_FLANK_MULT } : {}),
    ...(ranks !== 1 ? { regimentRanksAttackMult: ranks } : {})
  };
};
