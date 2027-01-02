// Why a fight stands as it does, in one line. "19%" came with nothing to say what made it 19 (owner 2027-01-01): the
// other House had an Umbrite Weapons Factory and the player none, which doubled its strength.
import { isCaptureHoldActive } from "@border-empires/shared";
import type { FrontierCombatSideBreakdown } from "@border-empires/shared";
import type { Tile, TileCombatBreakdown } from "../client-types.js";

export type OddsFactor = { label: string; mult: number };

const MISSING = /^(?:Attacker|Target) missing (.+)$/;
/** Factors smaller than this don't explain a likely loss. */
const WORTH_SAYING = 1.1;
const MAX_REASONS = 2;
/** From even odds up, the player needs no explaining. */
export const LIKELY_LOSS = 0.5;

const times = (mult: number): string => `×${Math.round(mult * 10) / 10}`;

/** One factor that hurts the player, `hurt` being how many times stronger it makes the other side. */
const reasonText = (label: string, hurt: number): string => {
  const missing = MISSING.exec(label)?.[1];
  return missing ? `You have no ${missing}: their strength ${times(hurt)}` : `${label}: ${times(hurt)} for them`;
};

const reasonsFrom = (hurting: readonly OddsFactor[]): string =>
  hurting
    .filter((factor) => factor.mult >= WORTH_SAYING)
    .sort((a, b) => b.mult - a.mult)
    .slice(0, MAX_REASONS)
    .map((factor) => reasonText(factor.label, factor.mult))
    .join(" · ");

const factorsOf = (side: FrontierCombatSideBreakdown): OddsFactor[] => [...side.infrastructure, ...side.battle];
const inverted = (factors: readonly OddsFactor[]): OddsFactor[] => factors.map(({ label, mult }) => ({ label, mult: 1 / Math.max(0.01, mult) }));

/** What makes the player's own attack a likely loss; "" when it isn't, or nothing stands out. */
export const attackOddsReason = (breakdown: TileCombatBreakdown | undefined, winChance = breakdown?.winChance): string =>
  !breakdown || winChance === undefined || winChance >= LIKELY_LOSS
    ? ""
    : reasonsFrom([...factorsOf(breakdown.defender), ...inverted(factorsOf(breakdown.attacker))]);

/** The same for the player's own tile under attack, from the factors the server sent (as the attacker feels them). */
export const defenceOddsReason = (factors: readonly OddsFactor[] | undefined, attackerWinChance: number | undefined): string =>
  !factors || attackerWinChance === undefined || attackerWinChance <= LIKELY_LOSS ? "" : reasonsFrom(factors);

type HoldTile = Pick<Tile, "ownershipState" | "captureHoldUntil" | "muster" | "ownerId">;

/** Ground just captured is held for a minute, then falls without a fight: waiting beats a bad roll. "" on other ground. */
export const waitOutHoldLine = (tile: HoldTile | undefined, nowMs = Date.now()): string => {
  // A flag's regiments hold frontier land for as long as the flag stands.
  if (!tile || !isCaptureHoldActive(tile, nowMs) || tile.muster?.ownerId === tile.ownerId) return "";
  return `Their troops leave in ${Math.ceil((tile.captureHoldUntil! - nowMs) / 1000)}s. Wait, and it falls without a fight`;
};
