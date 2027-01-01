// When an attack on garrisoned land becomes a battle between regiments (owner 2026-12-23, option C; shared
// regiments/regiment-battle.ts). Called while the attack's combat is rolled at launch
// (runtime-combat-support.ts resolveAttackCombat). Every garrisoned tile of a House fights (owner 2026-12-27, "Battles
// everywhere"): its garrison (garrisonUnit, whole for each battle), and every regiment waiting at a home within
// REGIMENT_GARRISON_RADIUS_TILES, nearest first. Regiments on the defender's muster flags within the same distance fight too, and make a battle of an attack on
// the frontier tile their flag stands on (owner 2026-12-27). Insurgents fight no battles, on either side. Only while REGIMENTS_ENABLED is on, and never for
// barbarians on either side. The battle's losses are applied when the attack resolves (runtime-lock-resolution.ts,
// regiments-runtime.ts applyBattle).
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import {
  MILITIA_UNIT_ID,
  REGIMENT_BATTLE_BASE_FRONTAGE,
  REGIMENT_GARRISON_RADIUS_TILES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  fightRegimentBattle,
  garrisonUnit,
  isFlagHeldFrontierTile,
  regimentBattleWinChance,
  type RegimentBattleWhy,
  regimentHomeAt,
  regimentRank,
  regimentsEnabled,
  wrapX,
  wrapY,
  type FrontierCombatPreview,
  type RegimentBattleInput,
  type RegimentBattleUnit,
  wrappedChebyshevDistance
} from "@border-empires/shared";
import { simulationTileKey } from "../seed-state/seed-state.js";

/** A battle fought at launch; its losses are applied when the attack resolves. */
export type RegimentBattleResult = {
  attackerWon: boolean;
  winChance: number;
  rounds: number;
  attackerStart: number;
  attackerLoss: number;
  defenderStart: number;
  militia: number;
  /** Strength each defending regiment lost, by regiment id (the militia is not a regiment). */
  regimentLosses: Record<string, number>;
  regimentIds: string[];
  militiaLoss: number;
  /** For the report's "why". */
  why: RegimentBattleWhy;
  /** Both sides' strength, start first, for the player who watches it (regimentBattleCourse). */
  course?: Array<[attacker: number, defender: number]>;
};

/** Steps of a battle sent to its attacker, who watches them over the fight's 15 seconds; a long one skips rounds. */
export const BATTLE_COURSE_STEPS = 12;

/** The start and up to BATTLE_COURSE_STEPS rounds, evenly spread, always with the last. */
export const regimentBattleCourse = (attackerStart: number, defenderStart: number, rounds: ReadonlyArray<{ attacker: number; defender: number }>): Array<[number, number]> => {
  const steps = Math.min(BATTLE_COURSE_STEPS, rounds.length);
  const course: Array<[number, number]> = [[Math.round(attackerStart), Math.round(defenderStart)]];
  for (let step = 1; step <= steps; step += 1) {
    const round = rounds[Math.ceil((step * rounds.length) / steps) - 1]!;
    course.push([Math.round(round.attacker), Math.round(round.defender)]);
  }
  return course;
};

export type RegimentBattleAttackInput = {
  tiles: ReadonlyMap<string, DomainTileState>;
  attackerId: string;
  defender: DomainPlayer | undefined;
  target: DomainTileState | undefined;
  x: number;
  y: number;
  /** The attacker's commitment: its strength. */
  commit: number;
  /** Today's modifier stack for the attack; its atkEff / defEff is the battle's edge. Only built for a battle. */
  preview: () => FrontierCombatPreview;
  targetHasActiveFort: boolean;
  enabled?: boolean;
  random?: () => number;
  /** The battle's win chance; regimentBattleWinChance unless given. */
  winChanceFor?: (battle: RegimentBattleInput) => number;
};


/**
 * Land an attack is a battle for: a House's garrisoned land, or the frontier tile a flag of regiments stands on.
 */
export const regimentBattleGround = (target: DomainTileState): boolean => target.ownershipState === "SETTLED" || isFlagHeldFrontierTile(target);

/** The defender's units for a battle at the target: the garrison (MILITIA_UNIT_ID), then its regiments in range. */
export const regimentBattleDefenders = (
  tiles: ReadonlyMap<string, DomainTileState>,
  defender: DomainPlayer,
  x: number,
  y: number,
  garrisoned: boolean
): RegimentBattleUnit[] => {
  const r = REGIMENT_GARRISON_RADIUS_TILES;
  const waiting = (defender.regiments ?? [])
    .filter((regiment) => regiment.status === "STATIONED" && regiment.size > 0)
    .filter((regiment) => wrappedChebyshevDistance(regiment.homeX, regiment.homeY, x, y) <= r)
    .filter((regiment) => regimentHomeAt(tiles.get(simulationTileKey(regiment.homeX, regiment.homeY)), defender.id) !== undefined)
    .map((regiment) => ({ id: regiment.id, strength: regiment.size, bonus: regimentRank(regiment.wins).mult, distance: wrappedChebyshevDistance(regiment.homeX, regiment.homeY, x, y) }));
  const onFlags: typeof waiting = [];
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      const tile = tiles.get(simulationTileKey(wrapX(x + dx, WORLD_WIDTH), wrapY(y + dy, WORLD_HEIGHT)));
      if (!tile) continue;
      if (tile.muster?.ownerId === defender.id && tile.muster.regiments) {
        for (const regiment of tile.muster.regiments) if (regiment.size > 0) onFlags.push({ id: regiment.id, strength: regiment.size, bonus: regimentRank(regiment.wins).mult, distance: Math.max(Math.abs(dx), Math.abs(dy)) });
      }
    }
  }
  const regiments = [...waiting, ...onFlags].sort((a, b) => a.distance - b.distance);
  return [garrisonUnit(garrisoned), ...regiments.map(({ id, strength, bonus }) => ({ id, strength, bonus }))];
};

/** What moved a battle's edge, strongest first, as the attacker feels it: a defender's ×1.5 Fort is mult 0.67. */
export const battleEdgeFactors = (preview: FrontierCombatPreview, kept = 4): RegimentBattleWhy["factors"] => {
  const sides = [
    ...[...preview.attacker.infrastructure, ...preview.attacker.battle].map((entry) => ({ label: entry.label, mult: entry.mult })),
    ...[...preview.defender.infrastructure, ...preview.defender.battle].map((entry) => ({ label: entry.label, mult: 1 / Math.max(0.01, entry.mult) }))
  ].filter((entry) => Math.abs(entry.mult - 1) >= 0.01);
  return sides
    .sort((a, b) => Math.abs(Math.log(b.mult)) - Math.abs(Math.log(a.mult)))
    .slice(0, kept)
    .map((entry) => ({ label: entry.label, mult: Math.round(entry.mult * 100) / 100 }));
};

/** The battle for an attack on garrisoned or flag-held land, or undefined when it keeps the single roll. */
export const regimentBattleForAttack = (input: RegimentBattleAttackInput): { result: RegimentBattleResult; preview: FrontierCombatPreview; attackerWon: boolean; winChance: number } | undefined => {
  if (!(input.enabled ?? regimentsEnabled())) return undefined;
  const { defender, target } = input;
  if (!defender || !target || !regimentBattleGround(target) || target.ownerId !== defender.id) return undefined;
  if (input.attackerId.startsWith("barbarian") || defender.id.startsWith("barbarian") || input.commit <= 0) return undefined;
  const defenders = regimentBattleDefenders(input.tiles, defender, input.x, input.y, target.ownershipState === "SETTLED");
  const militia = defenders[0]?.strength ?? 0;
  const preview = input.preview();
  const battle: RegimentBattleInput = {
    attackerStrength: input.commit,
    defenders,
    frontage: REGIMENT_BATTLE_BASE_FRONTAGE + (input.targetHasActiveFort ? 1 : 0),
    edge: preview.atkEff / Math.max(0.01, preview.defEff)
  };
  const outcome = fightRegimentBattle(battle, input.random);
  const regimentLosses: Record<string, number> = {};
  for (const [id, loss] of Object.entries(outcome.defenderLosses)) if (id !== MILITIA_UNIT_ID) regimentLosses[id] = loss;
  const winChance = (input.winChanceFor ?? regimentBattleWinChance)(battle);
  const defenderStart = defenders.reduce((sum, unit) => sum + unit.strength, 0);
  const result: RegimentBattleResult = {
    attackerWon: outcome.attackerWon,
    winChance,
    rounds: outcome.rounds.length,
    attackerStart: input.commit,
    attackerLoss: outcome.attackerLoss,
    defenderStart,
    militia,
    regimentLosses,
    regimentIds: defenders.filter((unit) => unit.id !== MILITIA_UNIT_ID).map((unit) => unit.id),
    militiaLoss: outcome.defenderLosses[MILITIA_UNIT_ID] ?? 0,
    why: {
      winChance,
      edge: Math.round(battle.edge * 100) / 100,
      factors: battleEdgeFactors(preview),
      attackerLuck: outcome.attackerLuck,
      defenderLuck: outcome.defenderLuck,
      ended: outcome.broke === "NONE" ? "GAVE_UP" : "BROKE"
    },
    course: regimentBattleCourse(input.commit, defenderStart, outcome.rounds)
  };
  return { result, preview, attackerWon: outcome.attackerWon, winChance };
};
