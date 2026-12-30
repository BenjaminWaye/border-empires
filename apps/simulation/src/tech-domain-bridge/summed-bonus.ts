import { domainEntryById, techEntryById } from "./tech-domain-catalogs.js";

/**
 * A House's percentage bonuses for `effectKey` added together, as a multiplier: ×1.25 and ×1.2 give ×1.45. Coin
 * bonuses add up (town-coin.ts in game-domain); multiplicativeEffectForPlayer is for effects that still compound.
 */
export const summedBonusMultiplierForPlayer = (
  player: { techIds: Iterable<string>; domainIds?: Iterable<string> | undefined },
  effectKey: string
): number => {
  let multiplier = 1;
  const add = (value: unknown): void => {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) multiplier += value - 1;
  };
  for (const techId of player.techIds) add(techEntryById.get(techId)?.effects?.[effectKey]);
  for (const domainId of player.domainIds ?? []) add(domainEntryById.get(domainId)?.effects?.[effectKey]);
  return multiplier;
};
