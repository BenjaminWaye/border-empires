// The combat terms of one ATTACK, split out of runtime-combat-support.ts so the
// same assembly serves the authoritative roll there and the AI's odds check
// (ai-attack-odds-runtime.ts): the AI weighs exactly the fight it would get.
import type { DomainTileState } from "@border-empires/game-domain";
import {
  commitOddsMultiplier,
  defendingFortVariant,
  isCommitOddsEligibleTarget,
  isFlagHeldFrontierTile,
  regimentWallsModifier,
  regimentsEnabled,
  shieldDefenseMultiplier,
  terrainCombatModifiers,
  type FrontierCombatModifiers,
  type FrontierCombatPreviewTile
} from "@border-empires/shared";
import { flagMomentumAttackMult } from "../afc-specializations/afc-battle-effects.js";
import { requiredMusterForTarget } from "../runtime-combat-resolution.js";
import type { LockedCombatInput, RuntimeCombatSupportContext } from "../runtime-combat-support.js";
import { targetFortPerimeterVariantFor, targetHasActiveFortFor, targetTownBesiegedFor } from "../runtime-combat-target-fort/runtime-combat-target-fort.js";
import { dockAttackMultiplierForOrigin } from "../runtime-natural-wonders.js";
import { activeRelicTiles, fieldGeneratorForTarget } from "../runtime-relics.js";
import { findShieldForDefender, shieldMatchAmount } from "../runtime-shield-flags.js";
import { regimentStandMultiplier } from "../regiments/regiment-stand.js";
import { regimentTacticsModifiers } from "../regiments/regiment-tactics-runtime.js";
import { multiplicativeEffectForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";
import {
  noWarIndustryEdgeForAttacker,
  noWarIndustryEdgeForDefender,
  salvageArmsMultForPlayer,
  titaniumWeaponsFactoryAttackMultForPlayer,
  titaniumWeaponsFactoryDefenseMultForPlayer,
  umbriteWeaponsFactoryAttackMultForPlayer,
  umbriteWeaponsFactoryDefenseMultForPlayer,
  weaponsWorkshopAttackMultForPlayer,
  weaponsWorkshopDefenseMultForPlayer
} from "../runtime-weapons-factory-mults.js";

export type ShieldConsumption = { tileKey: string; x: number; y: number; matched: number };

/** What an attack's combat terms read from the runtime. */
export type AttackCombatContext = Pick<
  RuntimeCombatSupportContext,
  "now" | "players" | "tiles" | "summaryForPlayer" | "isStructureDormant" | "ownedStructureCountForPlayer" | "ownedTownKeys" | "musterTilesByOwner" | "musterReservedByKey"
>;

export type AttackCombatInput = Pick<
  LockedCombatInput,
  "musterSourceKey" | "playerId" | "manpowerCost" | "originKey" | "originX" | "originY" | "targetX" | "targetY" | "targetKey"
>;

/**
 * The modifiers that depend only on who fights whom, not on which tile: tech,
 * weapons factories, relics and stat mods of both sides. Plain data, so it can
 * be exported to the AI planner's worker.
 */
export const attackSideModifiers = (ctx: AttackCombatContext, attackerId: string, defenderOwnerId: string | undefined): FrontierCombatModifiers => {
  const attacker = ctx.players.get(attackerId);
  const defender = defenderOwnerId ? ctx.players.get(defenderOwnerId) : undefined;
  const attackEdge = noWarIndustryEdgeForAttacker(ctx, attackerId, defenderOwnerId);
  const defenseEdge = noWarIndustryEdgeForDefender(ctx, attackerId, defenderOwnerId);
  return {
    relicAttackMult: activeRelicTiles(ctx, attackerId, "WARPRESS").length ? 1.5 : 1,
    attackVsSettledMult: attacker ? multiplicativeEffectForPlayer(attacker, "attackVsSettledMult") : 1,
    attackVsFortsMult: attacker ? multiplicativeEffectForPlayer(attacker, "attackVsFortsMult") : 1,
    attackVsBarbariansMult: attacker ? multiplicativeEffectForPlayer(attacker, "attackVsBarbariansMult") : 1,
    defenderOwnerId,
    fortDefenseMult: defender ? (multiplicativeEffectForPlayer(defender, "fortDefenseMult") + (defender.wonderFortDefenseBonus ?? 0)) : 1,
    // Legacy Weapons Workshop — retired (structure-registry-economic.ts),
    // kept wired for any copy a player already owns.
    weaponsWorkshopAttackMult: weaponsWorkshopAttackMultForPlayer(ctx, attackerId),
    weaponsWorkshopDefenseMult: weaponsWorkshopDefenseMultForPlayer(ctx, defenderOwnerId),
    // Titanium/Umbrite Weapons Factory — empire-wide, same convention as
    // weaponsWorkshopAttackMult/DefenseMult above (each side only ever
    // supplies its own side's field).
    titaniumWeaponsFactoryAttackMult: titaniumWeaponsFactoryAttackMultForPlayer(ctx, attackerId),
    titaniumWeaponsFactoryDefenseMult: titaniumWeaponsFactoryDefenseMultForPlayer(ctx, defenderOwnerId),
    umbriteWeaponsFactoryAttackMult: umbriteWeaponsFactoryAttackMultForPlayer(ctx, attackerId),
    umbriteWeaponsFactoryDefenseMult: umbriteWeaponsFactoryDefenseMultForPlayer(ctx, defenderOwnerId),
    salvageArmsAttackMult: salvageArmsMultForPlayer(ctx, attackerId),
    salvageArmsDefenseMult: salvageArmsMultForPlayer(ctx, defenderOwnerId),
    noWarIndustryVulnerabilityMult: attackEdge.mult,
    noWarIndustryVulnerabilityLabel: attackEdge.label,
    noWarIndustryDefenseVulnerabilityMult: defenseEdge.mult,
    noWarIndustryDefenseVulnerabilityLabel: defenseEdge.label,
    // General tech/domain "attack"/"defense" stat mods (e.g. Titanium Dominion's
    // +18% attack/defense) — persistent infrastructure, same tier as weapons
    // factories, previously computed but never actually applied to combat.
    attackerStatMult: attacker?.mods?.attack ?? 1,
    defenderStatMult: defender?.mods?.defense ?? 1
  };
};

/**
 * Everything buildFrontierCombatPreview/rollFrontierCombat needs for one
 * attack. The caller supplies the two terms worth reusing across targets:
 * `sides` (attackSideModifiers) and the siege aura at the target.
 */
export const attackCombatFor = (
  ctx: AttackCombatContext,
  attack: AttackCombatInput,
  previousTarget: DomainTileState | undefined,
  known: { sides: FrontierCombatModifiers; outpostMult: number }
): {
  target: FrontierCombatPreviewTile;
  modifiers: FrontierCombatModifiers;
  oddsScale: number;
  shield?: ShieldConsumption;
  /** The attack-muster floor the odds scale against (and a regiment battle sizes from). */
  base: number;
  /** Whether the commitment shapes the odds at all (SETTLED or held FRONTIER, not barbarians). */
  commitEligible: boolean;
  targetHasActiveFort: boolean;
} => {
  const defenderOwnerId = previousTarget?.ownerId;
  const attacker = ctx.players.get(attack.playerId);
  const defender = defenderOwnerId ? ctx.players.get(defenderOwnerId) : undefined;
  const targetHasActiveFort = targetHasActiveFortFor(ctx, previousTarget, defenderOwnerId, attack.targetKey);
  const modifiers: FrontierCombatModifiers = {
    ...known.sides,
    relicDefenseMult: previousTarget && defenderOwnerId && fieldGeneratorForTarget(ctx, defenderOwnerId, previousTarget) ? 1.5 : 1,
    attackerOutpostMult: known.outpostMult,
    dockAttackMult: dockAttackMultiplierForOrigin(attacker, ctx.tiles.get(attack.originKey), attack.playerId),
    nowMs: ctx.now(),
    attackerStatMult: (known.sides.attackerStatMult ?? 1) * flagMomentumAttackMult(attacker, ctx.tiles.get(attack.musterSourceKey ?? attack.originKey)?.muster, ctx.now()),
    defenderStatMult: (known.sides.defenderStatMult ?? 1) * (targetHasActiveFort && previousTarget?.town && defender ? multiplicativeEffectForPlayer(defender, "fortifiedTownDefenseMult") : 1),
    // Hills defense / river crossing (terrain-combat.ts), mirrored by the gateway's attack preview.
    ...terrainCombatModifiers({ x: attack.originX, y: attack.originY }, { x: attack.targetX, y: attack.targetY }),
    ...regimentWallsModifier(regimentsEnabled(), attack.playerId, defenderOwnerId),
    ...regimentTacticsModifiers({
      tiles: ctx.tiles,
      flagKeys: ctx.musterTilesByOwner.get(attack.playerId),
      attackerId: attack.playerId,
      launch: { x: attack.originX, y: attack.originY },
      target: { x: attack.targetX, y: attack.targetY },
      payingFlag: ctx.tiles.get(attack.musterSourceKey ?? attack.originKey),
      committed: attack.manpowerCost,
      battle: defenderOwnerId !== undefined && !defenderOwnerId.startsWith("barbarian")
    })
  };
  const target: FrontierCombatPreviewTile = previousTarget
    ? {
        terrain: previousTarget.terrain,
        ownershipState: previousTarget.ownershipState,
        dockId: previousTarget.dockId,
        townType: previousTarget.town?.type,
        fortVariant: targetHasActiveFort ? defendingFortVariant(previousTarget.fort) : undefined,
        fortPerimeterVariant: targetFortPerimeterVariantFor(ctx, previousTarget, defenderOwnerId),
        townBesieged: targetTownBesiegedFor(ctx, previousTarget, defenderOwnerId),
        breachShockUntil: previousTarget.breachShockUntil,
        captureHoldUntil: previousTarget.captureHoldUntil,
        heldByFlag: isFlagHeldFrontierTile(previousTarget)
      }
    : { terrain: "LAND" };
  // docs/replenishment-update-plan.md D6, revised: the odds ratio is scaled by
  // commit / base (applyOddsScale) for a SETTLED target -- `base` is the same attack-muster ladder cost
  // (structure-costs.ts requiredMusterForFort) the attack was required to
  // meet to launch at all, so committing exactly the floor (today's only
  // option until the commitment-choice UI ships) reproduces today's base_odds
  // unchanged. A FRONTIER tile still holding captured ground (capture-hold.ts)
  // rolls real combat too, so it scales the same way against its
  // FRONTIER_ATTACK_MUSTER_COST floor; plain FRONTIER is a guaranteed capture
  // and never reaches here. Barbarian-ORIGIN attacks (D6 "barbarians
  // keep a flat cost") are excluded too: validateFrontierCommand gives them
  // manpowerCost 0 (cooldown-gated, not manpower-gated), which would
  // otherwise divide-to-zero the odds here.
  const isCommitEligible = isCommitOddsEligibleTarget(previousTarget, ctx.now()) && attack.playerId !== "barbarian-1";
  const base = previousTarget ? requiredMusterForTarget({ ...previousTarget, fort: targetHasActiveFort ? previousTarget.fort : undefined }, attacker, defender) : 1;
  const commitMultiplier = isCommitEligible ? commitOddsMultiplier(attack.manpowerCost, base) : 1;
  // docs/muster-fronts-proposal.md §4: a shield flag (HOLD-mode, within
  // SHIELD_RADIUS_TILES, or any mode on its own tile) matches the attacker's
  // commitment up to what it holds, dividing shieldDefenseMultiplier back into
  // the attack-side boost commitOddsMultiplier just applied -- same gating as
  // the commit rule itself, but SETTLED targets only (not held FRONTIER).
  const shieldFlag = isCommitEligible && previousTarget?.ownershipState === "SETTLED" && defenderOwnerId
    ? findShieldForDefender(ctx.musterTilesByOwner, ctx.tiles, ctx.musterReservedByKey, defenderOwnerId, attack.targetKey, attack.targetX, attack.targetY)
    : undefined;
  const shieldMatched = shieldFlag ? shieldMatchAmount(shieldFlag.amount, attack.manpowerCost) : 0;
  const shieldMultiplier = shieldMatched > 0 ? shieldDefenseMultiplier(shieldMatched, base) : 1;
  return {
    target,
    modifiers,
    oddsScale: commitMultiplier / shieldMultiplier / regimentStandMultiplier(attack.playerId, previousTarget, base),
    base,
    commitEligible: isCommitEligible,
    targetHasActiveFort,
    ...(shieldFlag && shieldMatched > 0 ? { shield: { tileKey: shieldFlag.tileKey, x: shieldFlag.x, y: shieldFlag.y, matched: shieldMatched } } : {})
  };
};
