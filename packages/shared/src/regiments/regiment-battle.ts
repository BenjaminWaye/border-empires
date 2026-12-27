// Battles between regiments (owner 2026-12-23, "Let's try this", option C; docs/standing-regiments-plan.md §0).
// An attack on any garrisoned tile of a House is fought in rounds instead of one roll (owner 2026-12-27, "Battles
// everywhere"): the tile's garrison and the regiments within REGIMENT_GARRISON_RADIUS_TILES defend it. The garrison is
// the "militia" in code and on the wire: 50 soldiers (owner 2026-12-27), more behind a fort, whole for each battle.
//
// Each round both sides lose a share of the other side's fighting strength, times a luck roll
// per side for the whole battle (0.5-1.5) times a smaller one each round (0.75-1.25), with the usual
// combat modifiers folded into one edge (the attacker's effective power over the defender's: forts, hills, river,
// Garrisoned, Town, tech). Morale falls with losses, measured against the side's whole starting strength, so
// reserves give a side staying power. The first side at 0 morale (or 0 strength) breaks; after
// REGIMENT_BATTLE_MAX_ROUNDS the attacker gives up. Frontage limits how much fights at once, so a bigger army
// can't simply win: the defender fields its militia and REGIMENT_BATTLE_BASE_FRONTAGE units (one more behind a
// fort), the attacker one regiment's worth more than that.
//
// Win rates at the sizes a flag sends (ratio x defenders x 100; 2026-12-26, 3,000 samples, luck 0.5-1.5):
// against the garrison alone (2026-12-27, garrison 50 at x1.45), plain land 44% at 1:1 and sure at 2:1; hills or a
// town 10% at 1:1, 90% at 2:1; a Palisade 6% at 2:1, 60% at 3:1, 88% at 4:1; a Fort 0%. With one regiment there:
// plain land 0% at 1:1, 67-70% from 2:1; a town 0% at 1:1, 41-51% from 2:1 (frontage caps what fights at once, so
// more only adds staying power).

export const REGIMENT_GARRISON_RADIUS_TILES = 3;
export const REGIMENT_BATTLE_ROUND_LOSS = 0.1;
export const REGIMENT_BATTLE_MORALE_PER_LOSS = 1;
export const REGIMENT_BATTLE_MAX_ROUNDS = 10;
export const REGIMENT_BATTLE_BASE_FRONTAGE = 2;
/** One regiment's strength (REGIMENT_SIZE), as the attacker's frontage unit; kept here so this file imports nothing. */
export const REGIMENT_BATTLE_FRONT_UNIT = 100;
/** Soldiers in a tile's garrison, and the manpower garrisoning a tile costs while regiments are on (owner 2026-12-27). */
export const REGIMENT_GARRISON_SIZE = 50;
/** A fort's garrison, as a share of the tile's attack floor (requiredMusterForTarget): a Palisade 90, a Fort 180. */
export const REGIMENT_MILITIA_SHARE = 0.6;
/**
 * The "Garrisoned tile" bonus in a battle, over the single roll's 1.3: one full regiment beats a plain garrison 44% of
 * the time (owner 2026-12-27: 40-45%).
 */
export const REGIMENT_GARRISON_DEFENSE_MULT = 1.45;

/** The garrison defending a tile whose attack floor is `floor`; frontier a flag holds has only the floor's share. */
export const garrisonStrength = (floor: number, garrisoned: boolean): number =>
  Math.max(garrisoned ? REGIMENT_GARRISON_SIZE : 0, Math.round(floor * REGIMENT_MILITIA_SHARE));
/** How strongly the combat modifiers count in a battle (edge ** this). */
export const REGIMENT_BATTLE_EDGE_POWER = 1.25;
/**
 * Width of each side's battle-long luck roll, centred on 1: 0.5-1.5. It was 0.1-1.9 (fitted to today's single
 * roll), which let one roll swamp the preparation; halved after the 2026-12-26 playtest ("narrow the battle luck").
 */
export const REGIMENT_BATTLE_LUCK_WIDTH = 1.0;
export const REGIMENT_BATTLE_REPORTS_KEPT = 5;
export const MILITIA_UNIT_ID = "militia";

export type RegimentBattleUnit = { id: string; strength: number };

export type RegimentBattleInput = {
  attackerStrength: number;
  /** The militia first (MILITIA_UNIT_ID), then the stationed regiments nearest first. */
  defenders: readonly RegimentBattleUnit[];
  /** Defending units that fight at once; the militia is one of them. */
  frontage: number;
  /** The attacker's effective power over the defender's (atkEff / defEff); 1 is even. */
  edge: number;
};

export type RegimentBattleRound = { attacker: number; defender: number; attackerMorale: number; defenderMorale: number };

export type RegimentBattleOutcome = {
  attackerWon: boolean;
  broke: "ATTACKER" | "DEFENDER" | "NONE";
  rounds: RegimentBattleRound[];
  attackerLoss: number;
  /** Strength each defending unit lost, by id. */
  defenderLosses: Record<string, number>;
  /** Each side's battle-long luck roll (0.5-1.5), for the report's "why". */
  attackerLuck: number;
  defenderLuck: number;
};

const round1 = (value: number): number => Math.round(value * 10) / 10;

export const fightRegimentBattle = (input: RegimentBattleInput, random: () => number = Math.random): RegimentBattleOutcome => {
  const units = input.defenders.map((unit) => ({ id: unit.id, start: unit.strength, left: unit.strength }));
  const defenderStart = units.reduce((sum, unit) => sum + unit.start, 0);
  const attackerStart = input.attackerStrength;
  const frontage = Math.max(1, input.frontage);
  const attackerFront = (frontage + 1) * REGIMENT_BATTLE_FRONT_UNIT;
  const k = Math.max(0.01, input.edge) ** REGIMENT_BATTLE_EDGE_POWER;
  // Each side's luck for the whole battle (its commanders, the weather), on top of each round's die.
  const attackerLuck = 1 - REGIMENT_BATTLE_LUCK_WIDTH / 2 + random() * REGIMENT_BATTLE_LUCK_WIDTH;
  const defenderLuck = 1 - REGIMENT_BATTLE_LUCK_WIDTH / 2 + random() * REGIMENT_BATTLE_LUCK_WIDTH;
  let attacker = attackerStart;
  let attackerMorale = 1;
  let defenderMorale = 1;
  const rounds: RegimentBattleRound[] = [];
  let broke: RegimentBattleOutcome["broke"] = "NONE";
  if (attackerStart <= 0) broke = "ATTACKER";
  else if (defenderStart <= 0) broke = "DEFENDER";
  for (let round = 0; broke === "NONE" && round < REGIMENT_BATTLE_MAX_ROUNDS; round += 1) {
    const front = units.filter((unit) => unit.left > 0).slice(0, frontage);
    const defending = front.reduce((sum, unit) => sum + unit.left, 0);
    const attacking = Math.min(attacker, attackerFront);
    const toDefender = Math.min(defending, REGIMENT_BATTLE_ROUND_LOSS * attacking * k * attackerLuck * (0.75 + random() / 2));
    const toAttacker = Math.min(attacker, (REGIMENT_BATTLE_ROUND_LOSS * defending / k) * defenderLuck * (0.75 + random() / 2));
    for (const unit of front) unit.left = Math.max(0, unit.left - toDefender * (unit.left / defending));
    attacker -= toAttacker;
    attackerMorale -= (toAttacker / attackerStart) * REGIMENT_BATTLE_MORALE_PER_LOSS;
    defenderMorale -= (toDefender / defenderStart) * REGIMENT_BATTLE_MORALE_PER_LOSS;
    rounds.push({ attacker: round1(attacker), defender: round1(units.reduce((sum, unit) => sum + unit.left, 0)), attackerMorale: Math.max(0, round1(attackerMorale * 100)), defenderMorale: Math.max(0, round1(defenderMorale * 100)) });
    const defenderOut = defenderMorale <= 0 || units.every((unit) => unit.left <= 0);
    const attackerOut = attackerMorale <= 0 || attacker <= 0;
    if (defenderOut && attackerOut) broke = defenderMorale < attackerMorale ? "DEFENDER" : "ATTACKER";
    else if (defenderOut) broke = "DEFENDER";
    else if (attackerOut) broke = "ATTACKER";
  }
  const defenderLosses: Record<string, number> = {};
  for (const unit of units) if (unit.start - unit.left > 0) defenderLosses[unit.id] = round1(unit.start - unit.left);
  return { attackerWon: broke === "DEFENDER", broke, rounds, attackerLoss: round1(attackerStart - attacker), defenderLosses, attackerLuck: Math.round(attackerLuck * 100) / 100, defenderLuck: Math.round(defenderLuck * 100) / 100 };
};

/** The attacker's chance to win, by sampling the battle; for the result's shown odds. */
export const regimentBattleWinChance = (input: RegimentBattleInput, samples = 100, random: () => number = Math.random): number => {
  let wins = 0;
  for (let i = 0; i < samples; i += 1) if (fightRegimentBattle(input, random).attackerWon) wins += 1;
  return wins / samples;
};

/** What a House is told about a battle it fought (REGIMENTS push, newest first). */
export type RegimentBattleReport = {
  id: string;
  at: number;
  x: number;
  y: number;
  /** "ATTACKER" when this House attacked. */
  side: "ATTACKER" | "DEFENDER";
  won: boolean;
  rounds: number;
  attackerStart: number;
  attackerLoss: number;
  defenderStart: number;
  defenderLoss: number;
  militia: number;
  regiments: number;
  /** Regiments this House lost outright (strength 0). */
  regimentsLost: number;
  /** Why it went this way (playtest 2026-12-26: "battle reports don't say why I lost"). Absent on older reports. */
  why?: RegimentBattleWhy;
};

export type RegimentBattleWhy = {
  /** The attacker's chance to win before the dice, 0-1. */
  winChance: number;
  /** The attacker's edge over the defender (atkEff / defEff); 1 is even. */
  edge: number;
  /** What moved the edge, strongest first, each as the attacker feels it (a defender's ×1.5 Fort is mult 0.67). */
  factors: Array<{ label: string; mult: number }>;
  attackerLuck: number;
  defenderLuck: number;
  /** How it ended: the loser's morale broke, or the attacker gave up after the last round. */
  ended: "BROKE" | "GAVE_UP";
};

const isNum = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export const parseRegimentBattleReport = (raw: unknown): RegimentBattleReport | undefined => {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || (r.side !== "ATTACKER" && r.side !== "DEFENDER") || typeof r.won !== "boolean") return undefined;
  const fields = ["at", "x", "y", "rounds", "attackerStart", "attackerLoss", "defenderStart", "defenderLoss", "militia", "regiments", "regimentsLost"] as const;
  if (!fields.every((field) => isNum(r[field]))) return undefined;
  return r as unknown as RegimentBattleReport;
};
