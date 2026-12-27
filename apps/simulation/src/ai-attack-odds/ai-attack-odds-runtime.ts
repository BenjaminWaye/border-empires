// The odds an AI House's muster flag weighs before it attacks
// (muster-advance-scan.ts, muster-ai-disband.ts). Reuses the terms of the real
// combat roll (runtime-attack-combat.ts), so it weighs the fight as it
// stands now, at the minimum commitment.
import type { DomainTileState } from "@border-empires/game-domain";
import {
  applyOddsScale,
  buildFrontierCombatPreview,
  isUndefendedFrontierTile,
  regimentBattleWinChance,
  REGIMENT_ODDS_SAMPLES,
  targetOutpostMult,
  type FrontierCombatModifiers,
  type OutpostPosition,
  type RegimentBattleInput
} from "@border-empires/shared";
import { regimentBattleForAttack } from "../regiments/regiment-battle-attack.js";
import { superTileActionTarget } from "../landmark-super-tile/landmark-super-tile.js";
import { attackCombatFor, attackSideModifiers, type AttackCombatContext } from "../runtime-attack-combat/runtime-attack-combat.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { AI_MIN_FLAG_ATTACK_ODDS } from "./ai-attack-odds-policy.js";

/** Battles sampled per tile weighed: enough to tell a fair fight from a hopeless one, at a fraction of the report's cost. */
const AI_BATTLE_ODDS_SAMPLES = 40;

/** Win chance (0..1) of an attack from `from` on `enemy`, paid with `manpower` out of the flag at `flagKey`. */
export type AttackOddsFor = (attack: { from: DomainTileState; enemy: DomainTileState; manpower: number; flagKey: string }) => number;

/**
 * Odds lookup for one attacker. Build one per flag search and drop it: each
 * defender's factory and tech terms, which walk that House's towns, are worked
 * out once and reused for every tile the search weighs.
 */
export const createAttackOdds = (ctx: AttackCombatContext, attackerId: string, siegeBatteryKeys: Iterable<string>): AttackOddsFor => {
  // A human's flag weighs a battle at the odds its player is shown.
  const samples = ctx.players.get(attackerId)?.isAi === false ? REGIMENT_ODDS_SAMPLES : AI_BATTLE_ODDS_SAMPLES;
  // The dice are fixed, so equal battles read the same: a front guarded by one town is sampled once per search.
  const chanceByBattle = new Map<string, number>();
  const battleWinChance = (battle: RegimentBattleInput): number => {
    const key = `${battle.attackerStrength}|${battle.edge}|${battle.frontage}|${battle.defenders.map((unit) => unit.strength).join(",")}`;
    let chance = chanceByBattle.get(key);
    if (chance === undefined) chanceByBattle.set(key, (chance = regimentBattleWinChance(battle, samples)));
    return chance;
  };
  const sidesByDefender = new Map<string, FrontierCombatModifiers>();
  let siegeAuras: OutpostPosition[] | undefined;
  const auras = (): OutpostPosition[] => {
    if (siegeAuras) return siegeAuras;
    siegeAuras = [];
    for (const key of siegeBatteryKeys) {
      const tile = ctx.tiles.get(key);
      if (tile?.siegeBattery?.ownerId !== attackerId || tile.siegeBattery.status !== "active") continue;
      if (ctx.isStructureDormant(attackerId, key, "siegeBattery")) continue;
      siegeAuras.push({ x: tile.x, y: tile.y, variant: tile.siegeBattery.variant ?? "SIEGE_BATTERY" });
    }
    return siegeAuras;
  };
  return ({ from, enemy, manpower, flagKey }) => {
    if (isUndefendedFrontierTile(enemy, ctx.now())) return 1;
    // An attack on any tile of an AFC or relic site fights its centre.
    const target = superTileActionTarget(ctx.tiles, enemy);
    const defenderId = target.ownerId;
    if (!defenderId) return 1;
    let sides = sidesByDefender.get(defenderId);
    if (!sides) sidesByDefender.set(defenderId, (sides = attackSideModifiers(ctx, attackerId, defenderId)));
    const combat = attackCombatFor(
      ctx,
      {
        playerId: attackerId,
        manpowerCost: manpower,
        musterSourceKey: flagKey,
        originKey: simulationTileKey(from.x, from.y),
        originX: from.x,
        originY: from.y,
        targetKey: simulationTileKey(target.x, target.y),
        targetX: target.x,
        targetY: target.y
      },
      target,
      { sides, outpostMult: targetOutpostMult(auras(), target.x, target.y) }
    );
    // With regiments on, an attack near a home of the defender's is a battle, as in runtime-combat-support.ts.
    const battle = combat.commitEligible
      ? regimentBattleForAttack({ tiles: ctx.tiles, attackerId, defender: ctx.players.get(defenderId), target, x: target.x, y: target.y, commit: manpower, base: combat.base, preview: () => buildFrontierCombatPreview(combat.target, combat.modifiers), targetHasActiveFort: combat.targetHasActiveFort, winChanceFor: battleWinChance })
      : undefined;
    if (battle) return battle.winChance;
    return applyOddsScale(buildFrontierCombatPreview(combat.target, combat.modifiers).winChance, combat.oddsScale);
  };
};

/**
 * True when an AI flag should leave this tile alone. Only rival Houses' ground
 * is weighed: Insurgents and Planetary Defense camps are cleared as before.
 */
export const isPoorOddsAttack = (odds: AttackOddsFor, attack: Parameters<AttackOddsFor>[0]): boolean =>
  !attack.enemy.ownerId?.startsWith("barbarian") && attack.enemy.ownershipState !== "BARBARIAN" && odds(attack) < AI_MIN_FLAG_ATTACK_ODDS;

// Process counters for the skip and the disband, appended to /metrics by
// metrics-prometheus.ts (same pattern as muster-fill-pause.ts). Monotonic. The
// skip counts every tile-and-launch-tile pair of every search, not distinct tiles.
let flagTargetsSkipped = 0;
let flagsDisbanded = 0;
let battlesTooStrong = 0;
let battlesRefused = 0;

export const countPoorOddsFlagTargetSkipped = (): void => {
  flagTargetsSkipped += 1;
};
export const countPoorOddsFlagDisbanded = (): void => {
  flagsDisbanded += 1;
};
/** A tile (per search) guarded by more regiments than an AI House stakes on one battle. */
export const countAiBattleTooStrong = (): void => {
  battlesTooStrong += 1;
};
/** A planner attack refused because no flag in reach holds what the battle takes. */
export const countAiBattleRefused = (): void => {
  battlesRefused += 1;
};
export const aiBattleCounts = (): { tooStrong: number; refused: number } => ({ tooStrong: battlesTooStrong, refused: battlesRefused });
export const poorOddsFlagCounts = (): { targetsSkipped: number; flagsDisbanded: number } => ({ targetsSkipped: flagTargetsSkipped, flagsDisbanded });

export const renderAiAttackOddsPrometheusLines = (): string[] => [
  "# TYPE sim_ai_flag_poor_odds_target_skipped_total counter",
  `sim_ai_flag_poor_odds_target_skipped_total ${flagTargetsSkipped}`,
  "# TYPE sim_ai_flag_poor_odds_disbanded_total counter",
  `sim_ai_flag_poor_odds_disbanded_total ${flagsDisbanded}`,
  "# TYPE sim_ai_battle_too_strong_total counter",
  `sim_ai_battle_too_strong_total ${battlesTooStrong}`,
  "# TYPE sim_ai_battle_refused_total counter",
  `sim_ai_battle_refused_total ${battlesRefused}`
];
