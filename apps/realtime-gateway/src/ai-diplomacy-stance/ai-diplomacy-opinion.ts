// An AI's attitude toward one player (Civ IV-style: Furious .. Friendly) as
// a sum of named modifiers, plus whether the two are at war and who is
// winning it (Civ V-style war score). Pure; inputs come from the AI's memory
// (ai-diplomacy-memory.ts), the social store and the strength stance. The
// goodwill and attitude arithmetic is shared with the trade screen's gift
// preview (@border-empires/shared diplomacy-gift.ts).
import {
  attitudeForScore,
  BROKEN_ALLIANCE_OPINION_PENALTY,
  BROKEN_TRUCE_GRUDGE_OPINION_PENALTY,
  BROKEN_TRUCE_REPUTATION_OPINION_PENALTY,
  BROKEN_TRUCE_REPUTATION_OPINION_PENALTY_CAP,
  goodwillPointsFor,
  type AiAttitudeLevel
} from "@border-empires/shared";

import type { DiplomacyMemoryView } from "../ai-diplomacy-memory/ai-diplomacy-memory.js";
import type { AiDiplomacyStanceKind } from "./ai-diplomacy-stance.js";
import type { AiWarOutlook } from "./ai-war-outlook.js";
import { AI_TEMPERAMENTS, type AiTemperament } from "./ai-diplomacy-temperament.js";

export type AiAttitude = AiAttitudeLevel;
export type AiOpinionModifier = { label: string; value: number };

export type AiWarState = {
  atWar: boolean;
  /** Tiles the AI took from the player minus tiles the player took from it, both fading. */
  balance: number;
  /** The two sides of `balance`, rounded for display: the trade screen's war tally. */
  tilesTakenFromAi: number;
  tilesTakenByAi: number;
  aiWinning: boolean;
  aiLosing: boolean;
};

export type AiOpinion = {
  attitude: AiAttitude;
  score: number;
  modifiers: AiOpinionModifier[];
  war: AiWarState;
};

/** Fighting within this window means the two are still at war. */
export const AT_WAR_WINDOW_MS = 6 * 60 * 60_000;

/** Whether the pair have fought recently enough to still be at war. */
export const atWarFromMemory = (memory: Pick<DiplomacyMemoryView, "lastCombatAt">, now: number): boolean =>
  memory.lastCombatAt !== undefined && now - memory.lastCombatAt < AT_WAR_WINDOW_MS;

export const ATTITUDE_RANK: Record<AiAttitude, number> = { FURIOUS: 0, ANNOYED: 1, CAUTIOUS: 2, PLEASED: 3, FRIENDLY: 4 };

/** How long a refused first-contact demand holds the AI's attitude a step lower (the memory keeps it as long). */
export const DEMAND_REFUSAL_GRUDGE_MS = 24 * 60 * 60_000;
/** The highest score of the attitude one step below each attitude; FURIOUS has none. */
const ONE_STEP_LOWER_TOP: Record<AiAttitude, number | undefined> = { FRIENDLY: 24, PLEASED: 9, CAUTIOUS: -15, ANNOYED: -40, FURIOUS: undefined };

/**
 * The penalty that puts a score exactly one attitude step lower (owner, 2026-11-29: refusing a
 * Warlike or Vengeful House's demand costs one step): from wherever the score is in its band to
 * the top of the band below. 0 when already Furious.
 */
export const oneAttitudeStepPenalty = (score: number): number => {
  const top = ONE_STEP_LOWER_TOP[attitudeForScore(score)];
  return top === undefined ? 0 : Math.min(0, top - score);
};

export const computeAiOpinion = (input: {
  stanceKind: AiDiplomacyStanceKind;
  memory: DiplomacyMemoryView;
  requesterBrokeTruceWithAi: boolean;
  /** Truces broken with anyone else in the last 7 days (BROKEN_PACT_OPINION_WINDOW_MS). */
  requesterTruceBreaksWithOthers: number;
  /** The requester started breaking an alliance with this AI in the last 7 days. */
  requesterBrokeAllianceWithAi: boolean;
  bordersTouch: boolean;
  /** Coin per hour that "one hour of income" means for goodwill. */
  incomePerHour: number;
  /** Diplomatic Corps (AFC Chancery II): flat opinion the requester's envoys earn with every AI. */
  diplomaticCorpsBonus?: number;
  /** The AI's fixed personality; Measured when omitted. */
  temperament?: AiTemperament;
  /** The AI's read on the next couple of hours of war; STEADY when omitted. */
  outlook?: AiWarOutlook;
  now: number;
}): AiOpinion => {
  const { memory } = input;
  const temperament = input.temperament ?? AI_TEMPERAMENTS.MEASURED;
  const modifiers: AiOpinionModifier[] = [];
  const add = (label: string, value: number): void => {
    const rounded = Math.round(value);
    if (rounded !== 0) modifiers.push({ label, value: rounded });
  };

  if (input.requesterBrokeTruceWithAi) add("You broke a truce with us", -BROKEN_TRUCE_GRUDGE_OPINION_PENALTY);
  if (input.requesterTruceBreaksWithOthers > 0) {
    add(
      "You recently broke truces with others",
      -Math.min(BROKEN_TRUCE_REPUTATION_OPINION_PENALTY_CAP, BROKEN_TRUCE_REPUTATION_OPINION_PENALTY * input.requesterTruceBreaksWithOthers)
    );
  }
  if (input.requesterBrokeAllianceWithAi) add("You broke your oath to us", -BROKEN_ALLIANCE_OPINION_PENALTY);
  const tilesTaken = Math.round(memory.tilesTakenFromAi);
  if (tilesTaken > 0) add(`You took ${tilesTaken} of our ${tilesTaken === 1 ? "tile" : "tiles"}`, -Math.min(40, 4 * memory.tilesTakenFromAi * temperament.tileGrudge));
  else if (memory.lastPlayerAttackAt !== undefined && input.now - memory.lastPlayerAttackAt < 24 * 60 * 60_000) add("You attacked us", -10);
  add(input.bordersTouch ? "Our borders are contested" : "Our borders don't meet", input.bordersTouch ? -10 : 5);
  if (input.stanceKind === "OUTMATCHED") add("Fears your strength", 10);
  add("Gifts and payments you've made us", goodwillPointsFor(memory.goodwillCoin, input.incomePerHour));
  if (input.diplomaticCorpsBonus) add("Your diplomatic corps", input.diplomaticCorpsBonus);
  add(`${temperament.label} temperament`, temperament.opinionBaseline);

  // Last, so it lowers whatever the attitude would otherwise be by exactly one step.
  if (memory.demandRefusedAt !== undefined && input.now - memory.demandRefusedAt < DEMAND_REFUSAL_GRUDGE_MS) {
    const penalty = oneAttitudeStepPenalty(modifiers.reduce((sum, modifier) => sum + modifier.value, 0));
    if (penalty < 0) modifiers.push({ label: "You refused our demand", value: penalty });
  }
  const score = modifiers.reduce((sum, modifier) => sum + modifier.value, 0);
  const atWar = atWarFromMemory(memory, input.now);
  const balance = memory.tilesTakenByAi - memory.tilesTakenFromAi;
  // Weak or desperate only counts as losing while the AI isn't gaining ground:
  // an AI taking tiles from a stronger empire is winning that war, not paying for peace.
  // The war outlook (ai-war-outlook.ts) looks ahead: an AI whose reload will
  // win its land back isn't losing yet, and one being overrun is, even before
  // the tally shows it.
  const outlook = input.outlook?.kind;
  const aiLosing = atWar && outlook !== "HOLD_FOR_REFILL" && outlook !== "RETAKE_NOW" &&
    (outlook === "SUE_FOR_PEACE" || balance <= -2 || ((input.stanceKind === "SEEKING_PEACE" || input.stanceKind === "OUTMATCHED") && balance <= 0));
  const aiWinning = atWar && !aiLosing && (balance >= 2 || input.stanceKind === "WINNING");
  return {
    attitude: attitudeForScore(score),
    score,
    modifiers,
    war: { atWar, balance, tilesTakenFromAi: Math.round(memory.tilesTakenFromAi), tilesTakenByAi: Math.round(memory.tilesTakenByAi), aiWinning, aiLosing }
  };
};
