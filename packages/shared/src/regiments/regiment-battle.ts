// Battles between regiments (owner 2026-12-23, "Let's try this", option C; docs/standing-regiments-plan.md §0).
// An attack on any garrisoned tile of a House is fought in rounds instead of one roll (owner 2026-12-27, "Battles
// everywhere"): the tile's garrison and the regiments within REGIMENT_GARRISON_RADIUS_TILES defend it. The garrison is
// the "militia" in code and on the wire: 50 soldiers (owner 2026-12-27) behind any walls, whole for each battle.
//
// Each round both sides lose a share of the other side's fighting strength, times a luck roll
// per side for the whole battle (0.3-1.7) times a smaller one each round (0.75-1.25), with the usual
// combat modifiers folded into one edge (the attacker's effective power over the defender's: forts, hills, river,
// Garrisoned, Town, tech). Morale falls with losses, measured against the side's whole starting strength, so
// reserves give a side staying power. The first side at 0 morale (or 0 strength) breaks; after
// REGIMENT_BATTLE_MAX_ROUNDS the attacker gives up (rounds are worked out at launch: they cost no waiting). Frontage limits how much fights at once, so a bigger army
// can't simply win: the defender fields its militia and REGIMENT_BATTLE_BASE_FRONTAGE units (one more behind a
// fort), the attacker one regiment's worth more than that, and its regiments behind add a quarter of theirs.
//
// Win rates by army size are tabled in the plan (Tuning); regiment-battle.test.ts guards their shape.

export const REGIMENT_GARRISON_RADIUS_TILES = 3;
export const REGIMENT_BATTLE_ROUND_LOSS = 0.1;
export const REGIMENT_BATTLE_MORALE_PER_LOSS = 1;
/** Long enough for a side to break: at 10 (until 2026-12-27) a big garrison only had to outlast the attacker's patience. */
export const REGIMENT_BATTLE_MAX_ROUNDS = 30;
export const REGIMENT_BATTLE_BASE_FRONTAGE = 2;
/**
 * What the attacker's regiments behind the front add, against 1 at the front. At 0 (until 2026-12-27) Extra and Double
 * won no more than Normal: the front was already full at 2:1.
 */
export const REGIMENT_BATTLE_RESERVE_SHARE = 0.25;
/** One regiment's strength (REGIMENT_SIZE), as the attacker's frontage unit; kept here so this file imports nothing. */
export const REGIMENT_BATTLE_FRONT_UNIT = 100;
/** Soldiers in a tile's garrison, and the manpower garrisoning a tile costs while regiments are on (owner 2026-12-27). */
export const REGIMENT_GARRISON_SIZE = 50;
/** Who holds frontier a flag of regiments stands on, which has no garrison: a token guard. */
export const REGIMENT_FRONTIER_GUARD_SIZE = 9;
/**
 * What a garrison's soldiers count for behind their own defences: each fights as this many and takes this many to fell.
 * It is theirs alone, not the regiments' beside them, so it leaves forts and held towns as tuned. One full regiment
 * beats a plain garrison 40-45% of the time (owner 2026-12-27); re-measure it when the rounds or the luck change.
 */
export const REGIMENT_GARRISON_BONUS = 1.5;
/** How strongly the combat modifiers count in a battle (edge ** this). */
export const REGIMENT_BATTLE_EDGE_POWER = 1.25;
/**
 * Below this edge each further drop counts as its square root, so the strongest walls stay hard but not hopeless
 * (owner 2026-12-27: "0% doesn't sound good?"). It takes a fort, or several smaller defences together, to push the edge this low.
 */
export const REGIMENT_BATTLE_EDGE_KNEE = 0.5;
/**
 * Width of each side's battle-long luck roll, centred on 1: 0.3-1.7. It was 0.1-1.9 (fitted to today's single
 * roll), which let one roll swamp the preparation, then 0.5-1.5 after the 2026-12-26 playtest ("narrow the battle
 * luck"); with battles fought to the end that jumped from no chance at 1:1 to certain at 2:1 (owner 2026-12-27).
 */
export const REGIMENT_BATTLE_LUCK_WIDTH = 1.4;
/**
 * Of an attacker whose morale broke, the share of its strength that runs and lives. Morale and strength run out
 * together, so "your morale broke" meant every soldier dead, and no beaten army was ever left to fall back: 338 of 338 at
 * 87% ended a player's evening (round 20, pt-predator). It changes what a defeat costs, never who wins.
 */
export const REGIMENT_ROUT_SURVIVORS_SHARE = 0.25;
export const REGIMENT_BATTLE_REPORTS_KEPT = 5;
export const MILITIA_UNIT_ID = "militia";

/** `bonus`: how much more each of its soldiers counts for, in attack and in what it takes to fell one (1 unless given). */
export type RegimentBattleUnit = { id: string; strength: number; bonus?: number };

/**
 * The garrison defending a tile, the same behind any walls. Until 2026-12-27 a fort's was 0.6x its attack floor, so a
 * fort counted twice (its multiplier and up to 576 soldiers) and none could be taken.
 */
export const garrisonUnit = (garrisoned: boolean): RegimentBattleUnit =>
  garrisoned ? { id: MILITIA_UNIT_ID, strength: REGIMENT_GARRISON_SIZE, bonus: REGIMENT_GARRISON_BONUS } : { id: MILITIA_UNIT_ID, strength: REGIMENT_FRONTIER_GUARD_SIZE };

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
  /** Each side's battle-long luck roll (0.3-1.7), for the report's "why". */
  attackerLuck: number;
  defenderLuck: number;
};

/** What an edge is worth in a battle: edge ** power, easing off below the knee. */
export const regimentBattleEdgeEffect = (edge: number): number => {
  const known = Math.max(0.01, edge);
  const eased = known >= REGIMENT_BATTLE_EDGE_KNEE ? known : Math.sqrt(known * REGIMENT_BATTLE_EDGE_KNEE);
  return eased ** REGIMENT_BATTLE_EDGE_POWER;
};

const round1 = (value: number): number => Math.round(value * 10) / 10;

export const fightRegimentBattle = (input: RegimentBattleInput, random: () => number = Math.random): RegimentBattleOutcome => {
  const units = input.defenders.map((unit) => ({ id: unit.id, start: unit.strength, left: unit.strength, bonus: unit.bonus ?? 1 }));
  const defenderStart = units.reduce((sum, unit) => sum + unit.start, 0);
  const attackerStart = input.attackerStrength;
  const frontage = Math.max(1, input.frontage);
  const attackerFront = (frontage + 1) * REGIMENT_BATTLE_FRONT_UNIT;
  const k = regimentBattleEdgeEffect(input.edge);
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
    const defending = front.reduce((sum, unit) => sum + unit.left * unit.bonus, 0);
    const attacking = Math.min(attacker, attackerFront) + REGIMENT_BATTLE_RESERVE_SHARE * Math.max(0, attacker - attackerFront);
    const blow = Math.min(defending, REGIMENT_BATTLE_ROUND_LOSS * attacking * k * attackerLuck * (0.75 + random() / 2));
    const toAttacker = Math.min(attacker, (REGIMENT_BATTLE_ROUND_LOSS * defending / k) * defenderLuck * (0.75 + random() / 2));
    // The front unit takes the losses and the next steps up when it falls. Shared across the front, units shrank
    // without ever falling and kept the fresh regiments behind them out of the fight.
    let unabsorbed = blow;
    let toDefender = 0;
    for (const unit of front) {
      const hit = Math.min(unit.left, unabsorbed / unit.bonus);
      unit.left -= hit;
      unabsorbed -= hit * unit.bonus;
      toDefender += hit;
    }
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
  // Those who ran are out of the fight and alive: every round's count has them, so the numbers never jump back up.
  if (broke === "ATTACKER") {
    attacker = Math.max(attacker, attackerStart * REGIMENT_ROUT_SURVIVORS_SHARE);
    for (const fought of rounds) fought.attacker = round1(attackerStart - (attackerStart - fought.attacker) * (1 - REGIMENT_ROUT_SURVIVORS_SHARE));
  }
  const defenderLosses: Record<string, number> = {};
  for (const unit of units) if (unit.start - unit.left > 0) defenderLosses[unit.id] = round1(unit.start - unit.left);
  return { attackerWon: broke === "DEFENDER", broke, rounds, attackerLoss: round1(attackerStart - attacker), defenderLosses, attackerLuck: Math.round(attackerLuck * 100) / 100, defenderLuck: Math.round(defenderLuck * 100) / 100 };
};

/** Battles fought per shown percentage: about ±2 points, at well under a millisecond. */
export const REGIMENT_ODDS_SAMPLES = 400;

/** The nth sampled battle's dice, the same every time (mulberry32): for odds shown to a player, never for a real battle. */
const oddsDice = (battle: number): (() => number) => {
  let seed = Math.imul(battle + 1, 0x9e3779b1);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * The attacker's chance to win, by sampling the battle; for the odds a player is shown. Each sample is fought on its
 * own fixed dice, so one battle reads the same on every screen and in its report, and more regiments never read
 * lower (playtest 2026-12-27: 91% on the tile, 86% on the
 * sheet, and 85% for twice the regiments).
 */
export const regimentBattleWinChance = (input: RegimentBattleInput, samples = REGIMENT_ODDS_SAMPLES, random?: () => number): number =>
  regimentBattleForecast(input, samples, random).winChance;

/** `winCost`: the strength a win takes from the attacker, from a cheap one to a dear one (4 wins in 5 fall between); absent when no sample was won. */
export type RegimentBattleForecast = { winChance: number; winCost?: { low: number; high: number } };

/**
 * The win chance, and what a win costs: "91%" and then 270 of 518 gone "for +1 coin" read as a trick (six-player playtest
 * 2027-01-05, pt-predator).
 */
export const regimentBattleForecast = (input: RegimentBattleInput, samples = REGIMENT_ODDS_SAMPLES, random?: () => number): RegimentBattleForecast => {
  const costs: number[] = [];
  for (let i = 0; i < samples; i += 1) {
    const battle = fightRegimentBattle(input, random ?? oddsDice(i));
    if (battle.attackerWon) costs.push(battle.attackerLoss);
  }
  if (costs.length === 0) return { winChance: 0 };
  costs.sort((a, b) => a - b);
  const at = (share: number): number => Math.round(costs[Math.floor((costs.length - 1) * share)] ?? 0);
  return { winChance: costs.length / samples, winCost: { low: at(0.1), high: at(0.9) } };
};

/** What a House is told about a battle it fought (REGIMENTS push, newest first). */
export type RegimentBattleReport = {
  id: string;
  at: number;
  x: number;
  y: number;
  /** "ATTACKER" when this House attacked. */
  side: "ATTACKER" | "DEFENDER";
  /** The other House. Absent on older reports. */
  foeId?: string;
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
  /** Of those, the ones that fell guarding their home and fill up again there. */
  refilling?: number;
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
