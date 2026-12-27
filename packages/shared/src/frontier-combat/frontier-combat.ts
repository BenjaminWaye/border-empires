import type { FortVariant } from "../types.js";
import { combatWinChance } from "../math/math.js";
import { BREAKTHROUGH_DEBUFF_MULT, NO_WAR_INDUSTRY_ATTACK_VULNERABILITY_MULT } from "../config.js";
import { attackManpowerLossRangeForFort } from "../structure-costs/structure-costs.js";
import { CAPTURE_HOLD_DEFENSE_MULT, isCaptureHoldActive } from "../capture-hold/capture-hold.js";
import { fortPerimeterDefenseMult } from "../fort-perimeter/fort-perimeter.js";
import { regimentPerimeterMult, regimentWallMult, siegeVersusWallMult } from "../regiments/regiment-walls.js";
import { TOWN_BESIEGED_DEFENSE_MULT, TOWN_BESIEGED_LABEL } from "../town-siege/town-siege.js";

export type FrontierCombatPreviewTile = {
  terrain?: string | undefined;
  ownershipState?: string | undefined;
  dockId?: string | undefined;
  townType?: string | undefined;
  // Fort variant if the target tile has an active (not under-construction) fort owned by the defender.
  fortVariant?: FortVariant | undefined;
  // Strongest of the defender's forts whose perimeter covers this tile
  // (fort-perimeter.ts fortPerimeterSourceVariant). Only counts while SETTLED.
  fortPerimeterVariant?: FortVariant | undefined;
  // Breakthrough momentum: set when tile is freshly breached; debuffs defence.
  breachShockUntil?: number | undefined;
  // Post-capture hold window end (capture-hold.ts): a FRONTIER tile defends
  // until then instead of having zero defense.
  captureHoldUntil?: number | undefined;
  // A FRONTIER tile whose owner's flag holds regiments (capture-hold.ts isFlagHeldFrontierTile): it defends like held ground.
  heldByFlag?: boolean | undefined;
  // Town whose owner holds none of its ring, with a rival on it (town-siege.ts isTownBesieged).
  townBesieged?: boolean | undefined;
};

export type FrontierCombatBreakdownEntry = {
  label: string;
  mult: number;
};

// Splits each side's effective power into three tiers so the client can show
// its full "verify the math" breakdown: a flat base, persistent infrastructure
// investment (weapons factories, general tech/domain attack|defense mods —
// the same regardless of who you're fighting), and this-specific-battle
// situational factors (fort/town/dock/siege/tech-vs-target etc). infra and
// battle multipliers always multiply out to the same atkMult/defMult the
// legacy flat fields report.
export type FrontierCombatSideBreakdown = {
  base: number;
  infrastructure: FrontierCombatBreakdownEntry[];
  infrastructureMult: number;
  effectiveBase: number;
  battle: FrontierCombatBreakdownEntry[];
  battleMult: number;
  effective: number;
};

export type FrontierCombatPreview = {
  atkEff: number;
  defEff: number;
  defMult: number;
  atkMult: number;
  winChance: number;
  attacker: FrontierCombatSideBreakdown;
  defender: FrontierCombatSideBreakdown;
};

// Attacker-side multipliers come from the attacker's tech/domain effects;
// defender-side multipliers come from the defender's. The caller is expected
// to resolve both and pass them in here together.
export type FrontierCombatModifiers = {
  relicAttackMult?: number | undefined;
  relicDefenseMult?: number | undefined;
  attackerOutpostMult?: number;
  // Applied when the attack originates from a dock-crossing (origin tile is an owned dock).
  dockAttackMult?: number | undefined;
  attackVsSettledMult?: number;
  attackVsFortsMult?: number;
  attackVsBarbariansMult?: number;
  defenderOwnerId?: string | undefined;
  fortDefenseMult?: number;
  // Breakthrough momentum: current timestamp for breach-window check.
  nowMs?: number | undefined;
  // Weapons Workshop (retired — see structure-registry-economic.ts, replaced
  // by Titanium/Umbrite Weapons Factory below): an empire-wide attack/defense
  // multiplier derived from how many the attacker/defender owns
  // (WEAPONS_WORKSHOP_*_MULT_PER_BUILDING in config.ts), kept wired for any
  // copy a player already owns. Attacker's mult feeds atkMult, defender's
  // feeds defMult — each side only ever supplies its own side's field.
  weaponsWorkshopAttackMult?: number | undefined;
  weaponsWorkshopDefenseMult?: number | undefined;
  // Titanium/Umbrite Weapons Factory: like Weapons Workshop above, but the count
  // behind each multiplier is scoped to the connected-town network relevant
  // to that side of the fight (runtime-combat-support.ts), not a flat
  // empire-wide sum — see TITANIUM_WEAPONS_FACTORY_*_MULT_PER_BUILDING /
  // UMBRITE_WEAPONS_FACTORY_*_MULT_PER_BUILDING in config.ts.
  titaniumWeaponsFactoryAttackMult?: number | undefined;
  /** Precursor salvage fitted to House arms: +1% per developed salvage site, up to +10% (frontier-resource-effects.ts). */
  salvageArmsAttackMult?: number | undefined;
  salvageArmsDefenseMult?: number | undefined;
  titaniumWeaponsFactoryDefenseMult?: number | undefined;
  umbriteWeaponsFactoryAttackMult?: number | undefined;
  umbriteWeaponsFactoryDefenseMult?: number | undefined;
  // "Unarmed" vulnerability: doubles the attacker's effective attack when the
  // attacker owns a Weapons Factory type the defender owns none of anywhere
  // in their empire (NO_WAR_INDUSTRY_ATTACK_VULNERABILITY_MULT in config.ts;
  // see warIndustryEdge below) — an attack-side-only field.
  noWarIndustryVulnerabilityMult?: number | undefined;
  // Names exactly which factory type(s) the defender is missing (e.g.
  // "Target missing Umbrite Weapons Factory"), so the breakdown tells the
  // attacker what to look for instead of a generic "no war industry" line.
  // Falls back to a generic label if the caller doesn't supply one.
  noWarIndustryVulnerabilityLabel?: string | undefined;
  // Mirror of noWarIndustryVulnerabilityMult above, but from the defender's
  // side: doubles the defender's effective defense when the defender owns a
  // Weapons Factory type the ATTACKER owns none of — a defense-side-only field.
  noWarIndustryDefenseVulnerabilityMult?: number | undefined;
  // Mirror of noWarIndustryVulnerabilityLabel above, naming which factory
  // type(s) the attacker is missing.
  noWarIndustryDefenseVulnerabilityLabel?: string | undefined;
  // Generic tech/domain "attack"/"defense" stat mods (player.mods.attack /
  // player.mods.defense — recomputeMods in tech-domain-bridge.ts): persistent,
  // empire-wide, and independent of who/what is being fought, same tier as
  // the weapons-factory infrastructure mults above. Each side only ever
  // supplies its own side's field.
  attackerStatMult?: number | undefined;
  defenderStatMult?: number | undefined;
  // Terrain (terrain-combat.ts terrainCombatModifiers): the target stands on
  // hills / the attack crosses a river edge. Omitted when they don't apply.
  hillsDefenseMult?: number | undefined;
  riverCrossingAttackMult?: number | undefined;
  /** One House attacks another's garrisoned land with standing regiments on: every fort has the same wall, siege only breaks walls (regiment-walls.ts). */
  regimentWalls?: boolean | undefined;
};

// Builds the "missing X Weapons Factory" war-industry breakdown label from
// which factory type(s) a side actually lacks, so the UI names the specific
// building instead of a generic "no war industry" line. `subject` is
// "Target" for the attack-side label (defender is missing) or "Attacker"
// for the defense-side label (attacker is missing).
export const noWarIndustryLabel = (
  subject: "Target" | "Attacker",
  hasTitanium: boolean,
  hasUmbrite: boolean
): string => {
  if (!hasTitanium && !hasUmbrite) return `${subject} missing Titanium & Umbrite Weapons Factory`;
  if (!hasTitanium) return `${subject} missing Titanium Weapons Factory`;
  if (!hasUmbrite) return `${subject} missing Umbrite Weapons Factory`;
  return `${subject} has no war industry`;
};

// Which Weapons Factory types a player owns at least one of, empire-wide.
export type WarIndustryPresence = { titanium: boolean; umbrite: boolean };

// The "missing war industry" edge `holder` has over `other`: the flat
// NO_WAR_INDUSTRY_ATTACK_VULNERABILITY_MULT applies only for a factory type
// the holder owns and the other side lacks — lacking a type you don't own
// yourself earns nothing (two players with no factories get no bonus either
// way). The label names only those edge types. `subject` names the side
// that is missing them ("Target" when the attacker holds the edge,
// "Attacker" when the defender does). Shared by the sim's combat resolver
// and the gateway's attack preview so the two can never disagree.
export const warIndustryEdge = (
  subject: "Target" | "Attacker",
  holder: WarIndustryPresence,
  other: WarIndustryPresence
): { mult: number; label: string | undefined } => {
  const titaniumEdge = holder.titanium && !other.titanium;
  const umbriteEdge = holder.umbrite && !other.umbrite;
  if (!titaniumEdge && !umbriteEdge) return { mult: 1, label: undefined };
  return { mult: NO_WAR_INDUSTRY_ATTACK_VULNERABILITY_MULT, label: noWarIndustryLabel(subject, !titaniumEdge, !umbriteEdge) };
};

export const FRONTIER_COMBAT_MODULE = Symbol("frontier-combat");

// The flat power value every empire starts a fight with before any
// infrastructure or battle modifier is applied. Exported so the client can
// render the exact same "base attack/defense" number the server's combat
// math uses (tech tab, launch-attack breakdown) instead of re-deriving it.
export const BASE_COMBAT_POWER = 10;

const baseFortDefenseMult = (variant: FortVariant | undefined): number => {
  if (variant === "TITANIUM_BASTION") return 4;
  if (variant === "THUNDER_BASTION") return 6.5;
  if (variant === "PALISADE") return 1.35;
  if (variant === "FORT") return 2.5;
  return 1;
};

type SideMultBreakdown = { entries: FrontierCombatBreakdownEntry[]; mult: number };

// Folds a named multiplier into a running total, recording it as a labeled
// breakdown row only when it actually does something (mult present and != 1)
// so the UI never has to show a meaningless "×1.0" line.
const foldMult = (entries: FrontierCombatBreakdownEntry[], label: string, mult: number | undefined): number => {
  if (mult == null || mult === 1) return 1;
  entries.push({ label, mult });
  return mult;
};

const attackerInfrastructure = (modifiers: FrontierCombatModifiers): SideMultBreakdown => {
  const entries: FrontierCombatBreakdownEntry[] = [];
  let mult = 1;
  mult *= foldMult(entries, "Weapons Workshop", modifiers.weaponsWorkshopAttackMult);
  mult *= foldMult(entries, "Titanium Weapons Factory", modifiers.titaniumWeaponsFactoryAttackMult);
  mult *= foldMult(entries, "Umbrite Weapons Factory", modifiers.umbriteWeaponsFactoryAttackMult);
  mult *= foldMult(entries, "Precursor salvage", modifiers.salvageArmsAttackMult);
  mult *= foldMult(entries, "Manifests & Domains", modifiers.attackerStatMult);
  return { entries, mult };
};

const defenderInfrastructure = (modifiers: FrontierCombatModifiers): SideMultBreakdown => {
  const entries: FrontierCombatBreakdownEntry[] = [];
  let mult = 1;
  mult *= foldMult(entries, "Weapons Workshop", modifiers.weaponsWorkshopDefenseMult);
  mult *= foldMult(entries, "Titanium Weapons Factory", modifiers.titaniumWeaponsFactoryDefenseMult);
  mult *= foldMult(entries, "Umbrite Weapons Factory", modifiers.umbriteWeaponsFactoryDefenseMult);
  mult *= foldMult(entries, "Precursor salvage", modifiers.salvageArmsDefenseMult);
  mult *= foldMult(entries, "Manifests & Domains", modifiers.defenderStatMult);
  return { entries, mult };
};

/** The wall a garrisoned target stands behind: its own fort's or the strongest perimeter over it, never both. */
const targetWall = (target: FrontierCombatPreviewTile, modifiers: FrontierCombatModifiers): FrontierCombatBreakdownEntry | undefined => {
  const techMult = modifiers.fortDefenseMult ?? 1;
  const regimentWalls = modifiers.regimentWalls && target.ownershipState === "SETTLED";
  const ownFortMult = target.fortVariant ? (regimentWalls ? regimentWallMult(target.fortVariant) : baseFortDefenseMult(target.fortVariant)) * techMult : 1;
  const perimeterMult =
    target.fortPerimeterVariant && target.ownershipState === "SETTLED" ? (regimentWalls ? regimentPerimeterMult : fortPerimeterDefenseMult)(target.fortPerimeterVariant, techMult) : 1;
  if (target.fortVariant && ownFortMult >= perimeterMult) return { label: `Fort (${target.fortVariant})`, mult: ownFortMult };
  if (target.fortPerimeterVariant && perimeterMult > 1) return { label: `Fort perimeter (${target.fortPerimeterVariant})`, mult: perimeterMult };
  return undefined;
};

const attackerBattle = (target: FrontierCombatPreviewTile, modifiers: FrontierCombatModifiers): SideMultBreakdown => {
  const entries: FrontierCombatBreakdownEntry[] = [];
  let mult = 1;
  if (modifiers.regimentWalls && target.ownershipState === "SETTLED") mult *= foldMult(entries, "Siege engine vs walls", siegeVersusWallMult(modifiers.attackerOutpostMult, targetWall(target, modifiers)?.mult ?? 1));
  else mult *= foldMult(entries, "Siege/outpost proximity", modifiers.attackerOutpostMult);
  mult *= foldMult(entries, modifiers.noWarIndustryVulnerabilityLabel ?? "Target has no war industry", modifiers.noWarIndustryVulnerabilityMult);
  mult *= foldMult(entries, "Dock crossing", modifiers.dockAttackMult);
  mult *= foldMult(entries, "River crossing", modifiers.riverCrossingAttackMult);
  mult *= foldMult(entries, "Combat suits", modifiers.relicAttackMult);
  if (target.ownershipState === "SETTLED") mult *= foldMult(entries, "Manifests vs garrisoned tiles", modifiers.attackVsSettledMult);
  if (target.fortVariant) mult *= foldMult(entries, "Manifests vs forts", modifiers.attackVsFortsMult);
  if (modifiers.defenderOwnerId?.startsWith("barbarian")) mult *= foldMult(entries, "Manifests vs Insurgents", modifiers.attackVsBarbariansMult);
  return { entries, mult };
};

const defenderBattle = (target: FrontierCombatPreviewTile, modifiers: FrontierCombatModifiers): SideMultBreakdown => {
  const entries: FrontierCombatBreakdownEntry[] = [];
  // Legacy parity: frontier tiles provide no defensive effective power --
  // except a freshly captured one still inside its hold window
  // (capture-hold.ts), which defends like bare ground: CAPTURE_HOLD_DEFENSE_MULT
  // (folded like any other term, so no "x1.0" row while it is 1) and no
  // garrison, town or fort bonus (forts only defend once SETTLED).
  const holdingGround = (modifiers.nowMs != null && isCaptureHoldActive(target, modifiers.nowMs)) || (target.ownershipState === "FRONTIER" && target.heldByFlag === true);
  if (target.ownershipState === "FRONTIER" && !holdingGround) return { entries, mult: 0 };
  let mult = 1;
  mult *= foldMult(entries, modifiers.noWarIndustryDefenseVulnerabilityLabel ?? "Attacker has no war industry", modifiers.noWarIndustryDefenseVulnerabilityMult);
  if (holdingGround) {
    mult *= foldMult(entries, "Holding captured ground", CAPTURE_HOLD_DEFENSE_MULT);
  } else {
    mult *= foldMult(entries, "Ancient force field", modifiers.relicDefenseMult);
    mult *= foldMult(entries, "Garrisoned tile", target.ownershipState === "SETTLED" ? 1.3 : undefined);
    mult *= foldMult(entries, "Town", target.townType ? 1.2 : undefined);
    mult *= foldMult(entries, TOWN_BESIEGED_LABEL, target.townType && target.townBesieged ? TOWN_BESIEGED_DEFENSE_MULT : undefined);
    const wall = targetWall(target, modifiers);
    if (wall) {
      entries.push(wall);
      mult *= wall.mult;
    }
  }
  // High ground holds for garrisons and capture-holders alike (undefended
  // frontier already returned 0 above, so hills never make it defend).
  mult *= foldMult(entries, "Hills", modifiers.hillsDefenseMult);
  if (target.breachShockUntil != null && modifiers.nowMs != null && target.breachShockUntil > modifiers.nowMs) {
    mult *= foldMult(entries, "Breach shock", BREAKTHROUGH_DEBUFF_MULT);
  }
  return { entries, mult };
};

const buildFrontierCombatPreviewImpl = (
  target: FrontierCombatPreviewTile,
  modifiers: FrontierCombatModifiers = {}
): FrontierCombatPreview => {
  const atkInfra = attackerInfrastructure(modifiers);
  const atkBattle = attackerBattle(target, modifiers);
  const atkMult = atkInfra.mult * atkBattle.mult;
  const atkEff = BASE_COMBAT_POWER * atkMult;

  const defInfra = defenderInfrastructure(modifiers);
  const defBattle = defenderBattle(target, modifiers);
  const defMult = defInfra.mult * defBattle.mult;
  const defEff = BASE_COMBAT_POWER * defMult;

  return {
    atkEff,
    defEff,
    defMult,
    atkMult,
    winChance: combatWinChance(atkEff, defEff),
    attacker: {
      base: BASE_COMBAT_POWER,
      infrastructure: atkInfra.entries,
      infrastructureMult: atkInfra.mult,
      effectiveBase: BASE_COMBAT_POWER * atkInfra.mult,
      battle: atkBattle.entries,
      battleMult: atkBattle.mult,
      effective: atkEff
    },
    defender: {
      base: BASE_COMBAT_POWER,
      infrastructure: defInfra.entries,
      infrastructureMult: defInfra.mult,
      effectiveBase: BASE_COMBAT_POWER * defInfra.mult,
      battle: defBattle.entries,
      battleMult: defBattle.mult,
      effective: defEff
    }
  };
};

type FrontierCombatPreviewFn = ((
  target: FrontierCombatPreviewTile,
  modifiers?: FrontierCombatModifiers
) => FrontierCombatPreview) & {
  __combatModule: symbol;
};

export const buildFrontierCombatPreview: FrontierCombatPreviewFn = Object.assign(buildFrontierCombatPreviewImpl, {
  __combatModule: FRONTIER_COMBAT_MODULE
});

// Effort level: committing `commit` manpower against a target whose muster
// floor is `base` scales the attacker's ODDS RATIO (p / (1 - p)) by
// commit / base -- Normal (1x floor) leaves base odds unchanged, Extra (1.5x)
// scales odds 1.5x, Double (2x) 2x. Scaling odds rather than raw probability
// keeps win chance strictly below 100% and makes the boost matter most in
// contested fights, while hopeless fights stay hopeless. Applied on top of
// buildFrontierCombatPreview's winChance (today's full modifier stack:
// exposure, siege, weapons factories, tech) via applyOddsScale.
export const commitOddsMultiplier = (commit: number, base: number): number =>
  base > 0 ? Math.max(0, commit) / base : 1;

/** Scales a win probability's odds ratio by `scale` (>= 0); 0 -> 0, 1 -> unchanged, p === 1 stays 1. */
export const applyOddsScale = (winChance: number, scale: number): number => {
  if (winChance <= 0 || scale <= 0) return 0;
  if (winChance >= 1) return 1;
  const odds = (winChance / (1 - winChance)) * scale;
  return odds / (1 + odds);
};

// docs/muster-fronts-proposal.md §4: a shield flag matches the attacker's
// commitment (up to what it holds), applying `1 + shield_commit / base` as a
// defense factor -- the mirror of commitOddsMultiplier's attack-side boost.
// Divided into the attacker's effective winChance (see resolveAttackCombat in
// runtime-combat-support.ts), never multiplied into it. Both scale the odds
// ratio: the attack boost is commit/base and the shield's is 1 + shield/base,
// so a full match (shield == commit) leaves a net odds scale of
// (commit/base) / (1 + commit/base) -- always below 1 -- "attacking straight
// into a full shield is poor value" per the proposal's simulation notes.
export const shieldDefenseMultiplier = (shieldCommit: number, base: number): number =>
  base > 0 ? 1 + shieldCommit / base : 1;

const rollFrontierCombatImpl = (
  target: FrontierCombatPreviewTile,
  _actionType: "ATTACK" | "EXPAND",
  randomValue = Math.random(),
  modifiers: FrontierCombatModifiers = {},
  commitMultiplier = 1
): FrontierCombatPreview & { attackerWon: boolean } => {
  const preview = buildFrontierCombatPreview(target, modifiers);
  const winChance = Math.max(0, Math.min(1, applyOddsScale(preview.winChance, commitMultiplier)));
  return {
    ...preview,
    winChance,
    attackerWon: randomValue < winChance
  };
};

type RollFrontierCombatFn = ((
  target: FrontierCombatPreviewTile,
  actionType: "ATTACK" | "EXPAND",
  randomValue?: number,
  modifiers?: FrontierCombatModifiers,
  commitMultiplier?: number
) => FrontierCombatPreview & { attackerWon: boolean }) & {
  __combatModule: symbol;
};

export const rollFrontierCombat: RollFrontierCombatFn = Object.assign(rollFrontierCombatImpl, {
  __combatModule: FRONTIER_COMBAT_MODULE
});

// Manpower lost committing an attack against a barbarian or FRONTIER target
// (raid-cheap; committed manpower is tiny — 10/15 — well under the SETTLED
// floor). Kept as the old win-cheap/loss-expensive formula since these
// targets never carry a fort and were not part of the settled-attack
// rebalance below.
export const attackManpowerLoss = (committedManpower: number, attackerWon: boolean, atkEff: number, defEff: number): number => {
  if (committedManpower <= 0) return 0;
  if (attackerWon) return Math.max(10, committedManpower * 0.16);
  const combatRatio = defEff / Math.max(1, atkEff);
  return committedManpower * Math.min(1.25, 0.6 + combatRatio * 0.35);
};

// Expected manpower loss across both outcomes, weighted by win chance —
// used for a UI estimate since the actual loss on any single attack is random.
export const estimatedAttackManpowerLoss = (committedManpower: number, winChance: number, atkEff: number, defEff: number): number => {
  const lossOnWin = attackManpowerLoss(committedManpower, true, atkEff, defEff);
  const lossOnLoss = attackManpowerLoss(committedManpower, false, atkEff, defEff);
  return winChance * lossOnWin + (1 - winChance) * lossOnLoss;
};

// docs/replenishment-update-plan.md D6: "fixed loss = commitment" for a
// SETTLED target (fort or no fort) -- the caller (runtime-combat-support.ts)
// now sets manpowerLoss to the attack's actual committed manpower directly,
// win or lose. This replaces the earlier uniform-random draw within the fort
// tier's range (attackManpowerLossRangeForFort's min/max), which itself had
// replaced an even older win/loss-scaled formula. estimatedSettledAttackManpowerLoss
// stays as the UI's pre-commit estimate: since a manual attack still commits
// exactly the tier floor until the commitment-choice UI ships (D6's "no cap"
// commitment picker — not yet implemented), the estimate is that same floor,
// i.e. exact rather than an expected value.
export const estimatedSettledAttackManpowerLoss = (fortVariant: FortVariant | undefined): number =>
  attackManpowerLossRangeForFort(fortVariant).max;
