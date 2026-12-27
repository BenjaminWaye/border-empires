// When an attack on garrisoned land becomes a battle between regiments (owner 2026-12-23, option C; shared
// regiments/regiment-battle.ts). Called while the attack's combat is rolled at launch
// (runtime-combat-support.ts resolveAttackCombat). The defender fights when one of its towns or AFCs lies within
// REGIMENT_GARRISON_RADIUS_TILES of the target (or a fort with a regiment waiting on it): that home raises a free militia (REGIMENT_MILITIA_SHARE of the
// tile's attack floor, fresh for each battle), and every regiment waiting at a home in range joins it, nearest
// first. Regiments on the defender's muster flags within the same distance fight too, and make a battle of an attack on
// the frontier tile their flag stands on (owner 2026-12-27). With none in range, the attack keeps today's single roll. Only while REGIMENTS_ENABLED is on, and never for
// barbarians on either side. The battle's losses are applied when the attack resolves (runtime-lock-resolution.ts,
// regiments-runtime.ts applyBattle).
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import {
  MILITIA_UNIT_ID,
  REGIMENT_BATTLE_BASE_FRONTAGE,
  REGIMENT_GARRISON_RADIUS_TILES,
  REGIMENT_MILITIA_SHARE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  fightRegimentBattle,
  isFlagHeldFrontierTile,
  regimentBattleWinChance,
  type RegimentBattleWhy,
  regimentHomeAt,
  regimentsEnabled,
  wrapX,
  wrapY,
  type FrontierCombatPreview,
  type RegimentBattleInput,
  type RegimentBattleUnit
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
  /** The tile's attack floor (requiredMusterForTarget). */
  base: number;
  /** Today's modifier stack for the attack; its atkEff / defEff is the battle's edge. Only built for a battle. */
  preview: () => FrontierCombatPreview;
  targetHasActiveFort: boolean;
  enabled?: boolean;
  random?: () => number;
  /** The battle's win chance; regimentBattleWinChance unless given. */
  winChanceFor?: (battle: RegimentBattleInput) => number;
};

const distance = (ax: number, ay: number, bx: number, by: number): number => Math.max(Math.abs(ax - bx), Math.abs(ay - by));

/**
 * Land an attack can turn into a battle for: garrisoned land, or the frontier tile a flag of regiments stands on.
 * Whether it does is regimentBattleDefenders' call.
 */
export const regimentBattleGround = (target: DomainTileState): boolean => target.ownershipState === "SETTLED" || isFlagHeldFrontierTile(target);

/** The defender's units for a battle at the target, or undefined when no town, AFC or regiment of its own is in range. */
export const regimentBattleDefenders = (
  tiles: ReadonlyMap<string, DomainTileState>,
  defender: DomainPlayer,
  x: number,
  y: number,
  militia: number
): RegimentBattleUnit[] | undefined => {
  const r = REGIMENT_GARRISON_RADIUS_TILES;
  const waiting = (defender.regiments ?? [])
    .filter((regiment) => regiment.status === "STATIONED" && regiment.size > 0)
    .filter((regiment) => distance(regiment.homeX, regiment.homeY, x, y) <= r)
    .filter((regiment) => regimentHomeAt(tiles.get(simulationTileKey(regiment.homeX, regiment.homeY)), defender.id) !== undefined)
    .map((regiment) => ({ id: regiment.id, strength: regiment.size, distance: distance(regiment.homeX, regiment.homeY, x, y) }));
  // A town or AFC guards the land around it, and so does a fort with a regiment waiting on it (owner 2026-12-27:
  // forts hold regiments); a fort alone leaves its neighbours to today's roll.
  let homeInRange = false;
  const onFlags: typeof waiting = [];
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      const tile = tiles.get(simulationTileKey(wrapX(x + dx, WORLD_WIDTH), wrapY(y + dy, WORLD_HEIGHT)));
      if (!tile) continue;
      if (tile.muster?.ownerId === defender.id && tile.muster.regiments) {
        for (const regiment of tile.muster.regiments) if (regiment.size > 0) onFlags.push({ id: regiment.id, strength: regiment.size, distance: Math.max(Math.abs(dx), Math.abs(dy)) });
      }
      if (homeInRange) continue;
      const home = regimentHomeAt(tile, defender.id);
      if (home && home.kind !== "fort") homeInRange = true;
    }
  }
  const regiments = [...waiting, ...onFlags].sort((a, b) => a.distance - b.distance);
  if (!homeInRange && regiments.length === 0) return undefined;
  return [{ id: MILITIA_UNIT_ID, strength: militia }, ...regiments.map(({ id, strength }) => ({ id, strength }))];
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

/** The battle for an attack on garrisoned or flag-held land, or undefined when it keeps today's single roll. */
export const regimentBattleForAttack = (input: RegimentBattleAttackInput): { result: RegimentBattleResult; preview: FrontierCombatPreview; attackerWon: boolean; winChance: number } | undefined => {
  if (!(input.enabled ?? regimentsEnabled())) return undefined;
  const { defender, target } = input;
  if (!defender || !target || !regimentBattleGround(target) || target.ownerId !== defender.id) return undefined;
  if (input.attackerId.startsWith("barbarian") || defender.id.startsWith("barbarian") || input.commit <= 0) return undefined;
  const militia = Math.round(input.base * REGIMENT_MILITIA_SHARE);
  const defenders = regimentBattleDefenders(input.tiles, defender, input.x, input.y, militia);
  if (!defenders) return undefined;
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
  const result: RegimentBattleResult = {
    attackerWon: outcome.attackerWon,
    winChance,
    rounds: outcome.rounds.length,
    attackerStart: input.commit,
    attackerLoss: outcome.attackerLoss,
    defenderStart: defenders.reduce((sum, unit) => sum + unit.strength, 0),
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
    }
  };
  return { result, preview, attackerWon: outcome.attackerWon, winChance };
};
