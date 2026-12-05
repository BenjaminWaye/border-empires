/**
 * How the AI weighs EXPAND's distance price (expand-manpower-price.ts,
 * owner decision 2026-12-05): each candidate tile is priced as the runtime
 * will price it, tiles the House cannot pay for are skipped, and the rest
 * lose selection score for every manpower above the base price, so a near
 * tile beats an equally good far one and a far tile must be clearly worth
 * more to win. The utility policy then scores EXPAND lower as the chosen
 * candidate's surcharge grows (decisions.ts), so a long reach loses to a
 * Relay Beacon, a garrison or saving up.
 */
import { EXPAND_MANPOWER_COST, type ExpandPriceAnchor } from "@border-empires/shared";
import { expandManpowerPriceAt, type ExpandPricingPlayer } from "../expand-manpower-price/expand-manpower-price.js";

/** Selection score lost per manpower above the base price: one tile further (+5) costs 20, about a fifth of a scout tile's score. */
export const EXPAND_PRICE_SCORE_PER_MANPOWER = 4;

export type AiExpandPricing = {
  /** Price of an EXPAND from `from` onto `target`; a dock/bridge crossing (non-adjacent) is priced from where it lands. */
  priceAt: (from: { x: number; y: number }, target: { x: number; y: number }) => number;
  spendableManpower: number;
};

const isAdjacent = (a: { x: number; y: number }, b: { x: number; y: number }): boolean =>
  Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;

export const createAiExpandPricing = (
  player: ExpandPricingPlayer,
  anchors: readonly ExpandPriceAnchor[],
  spendableManpower: number
): AiExpandPricing => ({
  priceAt: (from, target) => expandManpowerPriceAt(player, isAdjacent(from, target) ? anchors : [target], target.x, target.y),
  spendableManpower
});

/** The candidate's price and score penalty, or undefined when the House can't pay it. */
export const pricedExpandCandidate = (
  pricing: AiExpandPricing | undefined,
  from: { x: number; y: number },
  target: { x: number; y: number }
): { price: number; scorePenalty: number } | undefined => {
  if (!pricing) return { price: EXPAND_MANPOWER_COST, scorePenalty: 0 };
  const price = pricing.priceAt(from, target);
  if (price > pricing.spendableManpower) return undefined;
  return { price, scorePenalty: (price - EXPAND_MANPOWER_COST) * EXPAND_PRICE_SCORE_PER_MANPOWER };
};
