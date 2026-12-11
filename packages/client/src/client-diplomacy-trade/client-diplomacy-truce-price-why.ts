/**
 * Why an AI's truce costs what it does, in one line under the deal verdict
 * (playtest day 6: the price rose from 115 to 170 coin with no reason given,
 * and the player read it as "no route to peace"). The parts come from the
 * gateway's own pricing (`AiDiplomacyPricing.truceParts`), so they add up to
 * the price shown.
 */

import { LONG_TRUCE_PRICE_MULTIPLIER, type TrucePriceParts } from "@border-empires/shared";

const BASE_REASON: Record<TrucePriceParts["baseReason"], string> = {
  peace: "base",
  attackedLately: "since you attacked them lately",
  atWar: "at war",
  aiWinning: "they're winning"
};

const ATTITUDE_LABEL: Record<TrucePriceParts["attitude"], string> = {
  FURIOUS: "Furious", ANNOYED: "Annoyed", CAUTIOUS: "Cautious", PLEASED: "Pleased", FRIENDLY: "Friendly"
};

const plural = (count: number, one: string): string => `${count} ${one}${count === 1 ? "" : "s"}`;

/** "Price: 58 at war (Furious ×2) · +40 for 10 tiles you took · …", or "" when there is nothing to explain. */
export const trucePriceWhy = (parts: TrucePriceParts | undefined, durationHours: 12 | 24, price: number | null): string => {
  if (!parts || price === null || price <= 0) return "";
  const scale = durationHours === 24 ? LONG_TRUCE_PRICE_MULTIPLIER : 1;
  const extras: Array<[number, string]> = [
    [Math.round(parts.reparations * scale), `for ${plural(parts.tilesTaken, "tile")} you took`],
    [Math.round(parts.repeat * scale), `for ${plural(parts.trucesBought, "truce")} bought while taking their land`],
    [Math.round(parts.freshAttack * scale), "for attacking in the last 30 min"]
  ];
  const shown = extras.filter(([coin]) => coin > 0);
  // The base takes up any rounding, so the line always adds up to the price.
  const base = Math.max(0, price - shown.reduce((sum, [coin]) => sum + coin, 0));
  const mood = parts.attitudeMultiplier !== 1 ? ` (${ATTITUDE_LABEL[parts.attitude]} ×${parts.attitudeMultiplier})` : "";
  // A desperate AI waives the base: the price is then only what you added to it.
  const items = [...(base > 0 ? [`${base} ${BASE_REASON[parts.baseReason]}${mood}`] : []), ...shown.map(([coin, why]) => `+${coin} ${why}`)];
  return ` Price: ${items.join(" · ")}.`;
};
