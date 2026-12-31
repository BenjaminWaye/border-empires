import type { DomainTileState } from "@border-empires/game-domain";
import { MILITIA_UNIT_ID, regimentsEnabled } from "@border-empires/shared";
import { regimentBattleDefenders, regimentBattleGround } from "../regiments/regiment-battle-attack.js";
import { regimentFlagFacts } from "../regiments/regiment-tactics-runtime.js";
import { activeRelicTiles, fieldGeneratorForTarget, type RelicReadContext } from "../runtime-relics.js";
import { fortWardIsReady } from "./afc-battle-effects.js";
import { targetTownBesiegedFor } from "../runtime-combat-target-fort/runtime-combat-target-fort.js";
import type { PlayerCombatSummary } from "@border-empires/sim-protocol";
import type { DomainPlayer } from "@border-empires/game-domain";
import type { AfcCombatFacts } from "@border-empires/sim-protocol";
import { concentratedFactoryEquivalent, type WeaponsFactoryMultContext } from "../runtime-weapons-factory-mults.js";

export function afcPlayerCombatFacts(player: DomainPlayer, context: WeaponsFactoryMultContext): AfcCombatFacts {
  return {
    factoryEquivalents: { titanium: concentratedFactoryEquivalent(context, player.id, "TITANIUM_WEAPONS_FACTORY"), umbrite: concentratedFactoryEquivalent(context, player.id, "UMBRITE_WEAPONS_FACTORY") }
  };
}

interface CombatSummaryContext extends WeaponsFactoryMultContext {
  summaryForPlayer: RelicReadContext["summaryForPlayer"];
  tiles: RelicReadContext["tiles"];
  players: ReadonlyMap<string, DomainPlayer>;
  now: () => number;
  factoryCountsFor: (id: string) => { titanium: number; umbrite: number };
  isFortDormant: (id: string, key: string) => boolean;
  musterTilesByOwner?: ReadonlyMap<string, ReadonlySet<string>> | undefined;
}
export function buildPlayerCombatSummary(context: CombatSummaryContext, playerId: string, target?: { x: number; y: number }): PlayerCombatSummary | undefined {
  const player = context.players.get(playerId);
  if (!player) return undefined;
  const key = target ? `${target.x},${target.y}` : undefined;
  const tile = key ? context.tiles?.get(key) : undefined;
  return { techIds: [...player.techIds], domainIds: [...(player.domainIds ?? [])], weaponsFactoryCounts: context.factoryCountsFor(playerId),
    relicCombatFacts: { attackMultiplier: activeRelicTiles(context, playerId, "WARPRESS").length ? 1.5 : 1,
      defenseMultiplier: tile && fieldGeneratorForTarget(context, playerId, tile) ? 1.5 : 1,
      dockAttackMultiplier: player.wonderDockAttackMultiplier ?? 1 },
    afcCombatFacts: { ...afcPlayerCombatFacts(player, context), ...(key ? { targetFortWardReady: Boolean(tile?.ownerId === playerId && !context.isFortDormant(playerId, key) && fortWardIsReady(context.players, tile, context.now())),
      targetTownBesieged: targetTownBesiegedFor(context, tile, playerId), ...targetRegimentDefendersFor(context, player, tile, target), ...(regimentsEnabled() ? { regimentsOn: true, regimentFlags: context.tiles ? regimentFlagFacts(context.tiles, context.musterTilesByOwner?.get(playerId), playerId) : [] } : {}) } : {}) } };
}

/** The regiments that would defend `tile` in a battle, for the attack preview's odds (regiment-battle-attack.ts). */
export const targetRegimentDefendersFor = (
  context: Pick<CombatSummaryContext, "tiles">,
  player: DomainPlayer,
  tile: DomainTileState | undefined,
  target: { x: number; y: number } | undefined
): Pick<AfcCombatFacts, "targetRegimentDefenders" | "targetRegimentBonuses"> => {
  if (!regimentsEnabled() || !target || !context.tiles || !tile || !regimentBattleGround(tile) || tile.ownerId !== player.id || player.id.startsWith("barbarian")) return {};
  const units = regimentBattleDefenders(context.tiles, player, target.x, target.y, tile.ownershipState === "SETTLED");
  const regiments = units.filter((unit) => unit.id !== MILITIA_UNIT_ID);
  const bonuses = regiments.map((unit) => unit.bonus ?? 1);
  return { targetRegimentDefenders: regiments.map((unit) => unit.strength), ...(bonuses.some((bonus) => bonus !== 1) ? { targetRegimentBonuses: bonuses } : {}) };
};
