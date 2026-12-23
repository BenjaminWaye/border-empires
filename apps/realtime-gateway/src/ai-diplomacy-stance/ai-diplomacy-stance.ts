// How a seeded AI feels about one specific player, and therefore whether it
// takes a truce or alliance offer from them. Pure: every input is read off
// the AI's and requester's subscription snapshots (see
// ai-diplomacy-stance-input.ts) plus the gateway's own truce-break records.
//
// Replaces the old manpower-only rule (accept iff free manpower <= 20% of
// cap), which read the AI's *free* pool only. Muster flags drain that pool
// into the flag (runtime-muster-tick.ts), so an AI massing an attack looked
// exhausted and accepted almost every truce. Mustered manpower now counts as
// the AI's own fighting strength. Whether a spent army actually seeks peace
// with this rival is decided in ai-war-exhaustion.ts.
//
// Hunger is no reason for peace (owner, 2026-12-23): a FOOD shortage makes the
// newest food users dormant but doesn't spend the army, and the planner
// already goes after a rival's farmland when food is short.

import type { AiFrontState } from "./ai-last-front.js";
import { warExhaustion, type RivalStrength, type WarExhaustionInput } from "./ai-war-exhaustion.js";

export type AiDiplomacyStanceKind = "DISTRUSTFUL" | "SEEKING_PEACE" | "OUTMATCHED" | "WINNING" | "INDIFFERENT" | "WARY";

export type AiDiplomacyStanceInput = {
  aiName: string;
  ai: WarExhaustionInput & {
    /** Leaderboard score; undefined when the snapshot carried no self entry. */
    score: number | undefined;
  };
  requester: RivalStrength & {
    score: number | undefined;
    manpowerCap: number | undefined;
  };
  /** Any requester-owned tile is adjacent to an AI-owned tile in the AI's view. */
  bordersTouch: boolean;
  /** An unfortified town or resource of the requester's near the AI's border (ai-conquest-worth.ts); false when omitted. */
  requesterLandWorthTaking?: boolean;
  /** The AI's army covers its current wars plus one more (ai-war-fronts.ts); undefined = unknown, treated as yes. */
  aiCanOpenFront?: boolean;
  /** Whether a truce with the requester would close the AI's last open front (ai-last-front.ts). */
  front: AiFrontState;
  /** The requester broke a truce with this AI earlier this season. */
  requesterBrokeTruceWithAi: boolean;
};

export type AiDiplomacyStance = {
  kind: AiDiplomacyStanceKind;
  /** Player-facing sentence, e.g. "Milo fears your strength." */
  reason: string;
  acceptsTruce: boolean;
  acceptsAlliance: boolean;
};

/** One side counts as clearly stronger once its strength is this multiple of the other's. */
export const DOMINANCE_RATIO = 1.25;

const strengthOf = (score: number | undefined, manpowerCap: number | undefined): number | undefined => {
  if (score !== undefined && score > 0) return score;
  if (manpowerCap !== undefined && manpowerCap > 0) return manpowerCap;
  return undefined;
};

/**
 * How many times stronger the AI is than the requester (score against score when both are known, else manpower
 * cap against manpower cap); 1 when either is unknown. Prices alliances (ai-diplomacy-pricing.ts).
 */
export const aiToRequesterStrength = (input: Pick<AiDiplomacyStanceInput, "ai" | "requester">): number => {
  const bothScored = (input.ai.score ?? 0) > 0 && (input.requester.score ?? 0) > 0;
  const ai = bothScored ? input.ai.score : strengthOf(undefined, input.ai.manpowerCap);
  const requester = bothScored ? input.requester.score : strengthOf(undefined, input.requester.manpowerCap);
  return ai && requester ? ai / requester : 1;
};

export const computeAiDiplomacyStance = (input: AiDiplomacyStanceInput): AiDiplomacyStance => {
  const name = input.aiName;
  if (input.requesterBrokeTruceWithAi) {
    return { kind: "DISTRUSTFUL", reason: `${name} doesn't trust you after you broke your truce.`, acceptsTruce: false, acceptsAlliance: false };
  }

  // Compare like with like: score against score when both are known,
  // otherwise manpower cap against manpower cap.
  const bothScored = (input.ai.score ?? 0) > 0 && (input.requester.score ?? 0) > 0;
  const aiStrength = bothScored ? input.ai.score : strengthOf(undefined, input.ai.manpowerCap);
  const requesterStrength = bothScored ? input.requester.score : strengthOf(undefined, input.requester.manpowerCap);
  const requesterRatio = aiStrength && requesterStrength ? requesterStrength / aiStrength : 1;

  const exhausted = warExhaustion(input.ai, input.requester, input.bordersTouch) === "EXHAUSTED";
  if (exhausted) {
    return {
      kind: "SEEKING_PEACE",
      reason: `${name} is looking for peace: their armies are spent.`,
      acceptsTruce: true,
      // A desperate AI only binds itself to someone at least as strong.
      acceptsAlliance: requesterRatio >= 1
    };
  }

  if (requesterRatio >= DOMINANCE_RATIO) {
    return { kind: "OUTMATCHED", reason: `${name} fears your strength.`, acceptsTruce: true, acceptsAlliance: true };
  }
  if (!input.bordersTouch) {
    return {
      kind: "INDIFFERENT",
      reason: `${name} has no quarrel with you: your borders don't meet.`,
      acceptsTruce: true,
      acceptsAlliance: false
    };
  }
  if (requesterRatio <= 1 / DOMINANCE_RATIO) {
    return { kind: "WINNING", reason: `${name} feels they're winning and wants to keep fighting.`, acceptsTruce: false, acceptsAlliance: false };
  }
  return { kind: "WARY", reason: `${name} is wary of you and won't lower their guard on a contested border.`, acceptsTruce: false, acceptsAlliance: false };
};
