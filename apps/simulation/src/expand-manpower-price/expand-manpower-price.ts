import { afcExpandPricingFrontierCount, expandManpowerCostForFrontierCount } from "@border-empires/shared";
import { multiplicativeEffectForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";

/** The techs and AFC picks (domain ids) that can change EXPAND's price. */
export type ExpandPricingPlayer = {
  techIds?: Iterable<string> | undefined;
  domainIds?: Iterable<string> | undefined;
};

/**
 * The manpower one EXPAND costs this player right now: the frontier-scaled
 * price (expand-manpower-cost.ts), read at the player's frontier count after
 * any `expandFrontierCountMult` discount (Dominion AFC halves it).
 *
 * The runtime charges this, the client is shown this, and the AI planners
 * judge EXPAND against it, so all three must call this one function. The AI
 * used to price the raw frontier count, so a discounted House was told an
 * expand cost up to twice what it would really pay.
 */
export const expandManpowerPriceForPlayer = (player: ExpandPricingPlayer, frontierTileCount: number): number =>
  expandManpowerCostForFrontierCount(
    afcExpandPricingFrontierCount(
      frontierTileCount,
      multiplicativeEffectForPlayer({ techIds: player.techIds ?? [], domainIds: player.domainIds }, "expandFrontierCountMult")
    )
  );
