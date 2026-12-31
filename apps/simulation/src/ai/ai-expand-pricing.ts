/**
 * How the AI weighs EXPAND's price (expand-manpower-price.ts). It is the same
 * everywhere since 2026-12-31, so nothing below lowers a score today; with a
 * distance surcharge again (EXPAND_COST_PER_TILE), each candidate is priced as the runtime
 * will price it, tiles the House cannot pay for are skipped, and the rest
 * lose selection score for every manpower above the base price, so a near
 * tile beats an equally good far one and a far tile must be clearly worth
 * more to win. The utility policy then scores EXPAND lower as the chosen
 * candidate's surcharge grows (decisions.ts), so a long reach loses to a
 * Relay Beacon, a garrison or saving up.
 */
import { EXPAND_MANPOWER_COST, expandManpowerCostForClaim, type ExpandPriceAnchor } from "@border-empires/shared";
import { expandDistanceCostMultForPlayer, type ExpandPricingPlayer } from "../expand-manpower-price/expand-manpower-price.js";

/** Selection score lost per manpower above the base price: 5 more costs 20, about a fifth of a scout tile's score. */
export const EXPAND_PRICE_SCORE_PER_MANPOWER = 4;

export type AiExpandPricing = {
  /** Price of an EXPAND from `from` onto `target`; a dock/bridge crossing (non-adjacent) is priced from where it lands. */
  priceAt: (from: { x: number; y: number }, target: { x: number; y: number }) => number;
  spendableManpower: number;
};

export const createAiExpandPricing = (
  player: ExpandPricingPlayer,
  anchors: readonly ExpandPriceAnchor[],
  spendableManpower: number
): AiExpandPricing => {
  const mult = expandDistanceCostMultForPlayer(player);
  return { priceAt: (from, target) => expandManpowerCostForClaim(target, anchors, mult, from), spendableManpower };
};

/** The candidate's price and score penalty, or undefined when the House can't pay it. */
export const pricedExpandCandidate = (
  pricing: AiExpandPricing | undefined,
  from: { x: number; y: number },
  target: { x: number; y: number }
): { price: number; scorePenalty: number } | undefined => {
  if (!pricing) return { price: EXPAND_MANPOWER_COST, scorePenalty: 0 };
  const price = pricing.priceAt(from, target);
  if (price > pricing.spendableManpower) return undefined;
  return { price, scorePenalty: Math.max(0, price - EXPAND_MANPOWER_COST) * EXPAND_PRICE_SCORE_PER_MANPOWER };
};
