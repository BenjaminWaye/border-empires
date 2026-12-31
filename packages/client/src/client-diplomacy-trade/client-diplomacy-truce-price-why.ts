/**
 * Why an AI's truce costs what it does, in one line under the deal verdict
 * (playtest day 6: the price rose from 115 to 170 coin with no reason given,
 * and the player read it as "no route to peace"). The parts come from the
 * gateway's own pricing (`AiDiplomacyPricing.truceParts`), so they add up to
 * the price shown.
 */

import { LONG_TRUCE_PRICE_MULTIPLIER, type TrucePriceParts } from "@border-empires/shared";

const BASE_REASON: Record<TrucePriceParts["baseReason"], string> = {
  peace: "base, follows their income",
  attackedLately: "since you attacked them lately",
  atWar: "at war",
  aiWinning: "they're winning"
};

const ATTITUDE_LABEL: Record<TrucePriceParts["attitude"], string> = {
  FURIOUS: "Furious", ANNOYED: "Annoyed", CAUTIOUS: "Cautious", PLEASED: "Pleased", FRIENDLY: "Friendly"
};

/**
 * The AI's memory fades, so its counts are fractions (1.73 tiles). Round them
 * for display; one that rounds to nothing still costs coin, so it reads without
 * a number.
 */
const counted = (count: number, one: string, none: string): string => {
  const shown = Math.round(count);
  return shown < 1 ? none : `${shown} ${one}${shown === 1 ? "" : "s"}`;
};

/** "Price: 58 at war (Furious ×2) · +40 for 10 tiles you took · …", or "" when there is nothing to explain. */
export const trucePriceWhy = (parts: TrucePriceParts | undefined, durationHours: 12 | 24, price: number | null): string => {
  if (!parts || price === null || price <= 0) return "";
  const scale = durationHours === 24 ? LONG_TRUCE_PRICE_MULTIPLIER : 1;
  const extras: Array<[number, string]> = [
    [Math.round(parts.reparations * scale), `for ${counted(parts.tilesTaken, "tile", "land")} you took`],
    [Math.round(parts.repeat * scale), `for ${counted(parts.trucesBought, "earlier truce", "earlier truces")}`],
    [Math.round(parts.freshAttack * scale), "for a fresh attack"]
  ];
  const shown = extras.filter(([coin]) => coin > 0);
  // Rescaling rounded parts can pass the price by a coin when there is no base to absorb it.
  const over = shown.reduce((sum, [coin]) => sum + coin, 0) - price;
  const last = shown[shown.length - 1];
  if (over > 0 && last) last[0] = Math.max(0, last[0] - over);
  // The base takes up any rounding, so the line always adds up to the price.
  const base = Math.max(0, price - shown.reduce((sum, [coin]) => sum + coin, 0));
  const mood = parts.attitudeMultiplier !== 1 ? ` (${ATTITUDE_LABEL[parts.attitude]} ×${parts.attitudeMultiplier})` : "";
  // A desperate AI waives the base: the price is then only what you added to it.
  const items = [...(base > 0 ? [`${base} ${parts.lastFront ? "to close their last front" : BASE_REASON[parts.baseReason]}${mood}`] : []), ...shown.map(([coin, why]) => `+${coin} ${why}`)];
  return ` Price: ${items.join(" · ")}.`;
};
