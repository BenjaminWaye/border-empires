// An AI's read on one side of a fealty offer. evaluateAiDiplomacy prices both
// sides (ai-diplomacy-pricing.ts: the AI as liege, ai-fealty-sworn-pricing.ts:
// the AI sworn); everything that answers or rechecks an alliance offer reads
// `pricing.required.alliance` and `allianceRefusal`, so this puts the side the
// offer's record names there. An offer with no liege on record (stored before
// 2026-11-29) is read as the AI being liege, the one price there was then.
import { hasLiege, pricingForFealtySide, type AllianceFealty } from "@border-empires/shared";

import type { AiDiplomacyEvaluation } from "./ai-diplomacy-evaluation.js";

/** True when the offer's record makes the AI the liege. */
export const aiIsLiegeOf = (fealty: AllianceFealty | undefined, aiPlayerId: string): boolean =>
  !hasLiege(fealty) || fealty.liegePlayerId === aiPlayerId;

/** The evaluation as one side of a fealty bond sees it: that side's alliance price and refusal. */
export const evaluationForFealtySide = <E extends Pick<AiDiplomacyEvaluation, "pricing" | "allianceRefusal" | "aiSwornRefusal">>(
  evaluation: E,
  aiIsLiege: boolean
): E => {
  if (aiIsLiege) return evaluation;
  const { allianceRefusal: _liegeRefusal, ...rest } = evaluation;
  return {
    ...rest,
    pricing: pricingForFealtySide(evaluation.pricing, false),
    ...(evaluation.aiSwornRefusal ? { allianceRefusal: evaluation.aiSwornRefusal } : {})
  } as E;
};
