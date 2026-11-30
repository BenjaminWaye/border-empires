// An AI prices the two sides of a fealty bond separately (realtime-gateway
// ai-diplomacy-pricing.ts): being liege to a House that swears to it, or
// swearing fealty to a House that demands it. Every offer check
// (requiredForOffer, evaluateAiOffer, aiCounterOffer) reads
// `required.alliance`, so this picks the side an offer names and puts its
// price there.
import type { AiDiplomacyPricing } from "../diplomacy-terms/diplomacy-terms.js";

/**
 * The pricing for a fealty offer in which the AI is liege (`aiIsLiege`) or the
 * sworn House. A gateway older than the two-sided price has no `aiSworn`:
 * its one price stands for both.
 */
export const pricingForFealtySide = (pricing: AiDiplomacyPricing, aiIsLiege: boolean): AiDiplomacyPricing => {
  if (aiIsLiege || pricing.required.aiSworn === undefined) return pricing;
  return { ...pricing, required: { ...pricing.required, alliance: pricing.required.aiSworn } };
};
