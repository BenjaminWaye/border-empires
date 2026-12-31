// Town growth upgrade tile-action split out of client-tile-action-logic.ts to
// keep that file from growing past the repo's 500-line cap.
import { manpowerPerBatch, supportRingRadiusForTier, TOWN_MANPOWER_BY_TIER, type TownGrowthUpgradeView } from "@border-empires/shared";
import { townPopulationMultiplier } from "@border-empires/game-domain";
import type { ClientState } from "../client-state/client-state.js";
import { garrisonTownPlotsAction } from "../client-town-ring-garrison/client-town-plot-garrison.js";
import { displayTownPopulationTierLabel } from "../client-town-growth/client-town-growth.js";
import { townGrowthUpgradeQuote } from "../client-town-growth/client-town-growth-quote.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { nextTierUnrulyWarning } from "../client-town-biota/client-town-biota-forecast.js";
import { townNextTierBiotaShortfall } from "../client-town-biota/client-town-next-tier-biota.js";
import { freeSlotsOf, resourceSlotReasonText } from "./client-resource-slot-reason.js";
import { tileActionAvailability } from "./client-tile-action-logic.js";

const previousTierOf = (tier: TownGrowthUpgradeView["targetTier"]): "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" =>
  tier === "TOWN" ? "SETTLEMENT" : tier === "CITY" ? "TOWN" : tier === "GREAT_CITY" ? "CITY" : "GREAT_CITY";

/** "Upgrade Great City to Monumental City": both names from the one display label (Playtest Run 7 saw "Metropolis" here). */
export const townGrowthUpgradeLabel = (targetTier: TownGrowthUpgradeView["targetTier"]): string =>
  `Upgrade ${displayTownPopulationTierLabel(previousTierOf(targetTier))} to ${displayTownPopulationTierLabel(targetTier)}`;

const townGrowthUpgradeBonusDetail = (targetTier: "CITY" | "GREAT_CITY" | "METROPOLIS"): string => {
  const incomeBonusPercent = Math.round((townPopulationMultiplier(targetTier) - 1) * 100);
  const manpower = TOWN_MANPOWER_BY_TIER[targetTier];
  const manpowerRegen = Math.round(manpowerPerBatch(manpower.regenPerMinute));
  const ringBonus =
    supportRingRadiusForTier(targetTier) > supportRingRadiusForTier(previousTierOf(targetTier))
      ? " Adds a second ring of build tiles around the town."
      : "";
  return `+${incomeBonusPercent}% coin income, ${manpower.cap} manpower cap, +${manpowerRegen} manpower per batch.${ringBonus}`;
};

export const townGrowthActionForUpgrade = (
  state: ClientState,
  upgrade: TownGrowthUpgradeView | undefined,
  town?: Tile
): TileActionDef | undefined => {
  if (!upgrade?.available) return undefined;
  // §5.4/user decision: gold + 1 free FOOD slot (the upgrade permanently
  // adds +1 FOOD slot demand to the town, townFoodSlotDemandForTier) —
  // replacing the old FOOD-stockpile lump-sum check now that FOOD has no
  // stockpile.
  const hasGold = state.gold >= upgrade.goldCost;
  const freeFood = freeSlotsOf(state.resourceSlots, "FOOD");
  const hasFoodSlot = freeFood >= 1;
  const enabled = hasGold && hasFoodSlot;
  const id =
    upgrade.targetTier === "TOWN"
      ? "grow_settlement_to_town"
      : upgrade.targetTier === "CITY"
        ? "grow_town_to_city"
        : upgrade.targetTier === "GREAT_CITY"
          ? "grow_city_to_great_city"
          : "grow_great_city_to_monumental_city";
  const label = townGrowthUpgradeLabel(upgrade.targetTier);
  const detail =
    upgrade.targetTier === "TOWN"
      ? "Unlocks town-tier growth and upkeep."
      : townGrowthUpgradeBonusDetail(upgrade.targetTier);
  // Shown before paying, enabled or not: a City upgraded without the biota for its next tier turned Unruly (Playtest Run 6).
  // A Town becoming a City is forecast too, though the biota list doesn't hold it yet (Playtest Run 7 review).
  const warning = town ? nextTierUnrulyWarning(townNextTierBiotaShortfall(state, town, upgrade.targetTier)) : undefined;
  const missingReason = [...(hasGold ? [] : [`Need ${upgrade.goldCost} coin`]), ...(hasFoodSlot ? [] : [resourceSlotReasonText("FOOD", 1, freeFood)])].join(" · ");
  return {
    id,
    label,
    ...(enabled ? { detail } : {}),
    ...(warning ? { warning } : {}),
    ...tileActionAvailability(enabled, missingReason, `${upgrade.goldCost} coin + 1 FOOD slot`)
  };
};

/** A town tile's growth upgrade (when available) and its "Garrison N plots" (when any plot is left to garrison). */
export const townGrowthAndPlotActions = (state: ClientState, tile: Tile): TileActionDef[] => {
  const growth = townGrowthActionForUpgrade(state, townGrowthUpgradeQuote(state.tiles, tile, state.me), tile);
  const plots = garrisonTownPlotsAction(state, tile);
  return [...(plots ? [plots] : []), ...(growth ? [growth] : [])];
};
