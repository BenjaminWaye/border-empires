// Asks before a town tier upgrade is sent. Playtest Run 7: the upgrade went out
// on one tap, so players paid coin and a FOOD slot and fell into Unruly with no
// warning. The sheet lists what the upgrade takes (coin after any Census Hall
// discount, one more FOOD slot for good) and, when the next tier would be short
// of sedative biota, the Unruly penalty the town screen also shows.
import { CENSUS_HALL_TOWN_TIER_UPGRADE_GOLD_COST_MULT, type TownGrowthUpgradeView } from "@border-empires/shared";
import { createConfirmSheet, type BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import type { ClientState } from "../client-state/client-state.js";
import type { NextTierBiotaShortfall } from "../client-town-biota/client-town-biota-forecast.js";
import { townNextTierBiotaShortfall } from "../client-town-biota/client-town-next-tier-biota.js";
import { displayTownPopulationTierLabel } from "../client-town-growth/client-town-growth.js";
import { townGrowthUpgradeQuote, townHasActiveCensusHall } from "../client-town-growth/client-town-growth-quote.js";
import { upgradeBiotaWarning } from "../client-hud-v2/client-hud-v2-town-biota-fix.js";
import type { Tile } from "../client-types.js";

type ConfirmState = Pick<ClientState, "tiles" | "me" | "manpowerBreakdown" | "resourceSlots">;

type Need = { received: number; needed: number };

const CENSUS_HALL_DISCOUNT_PERCENT = Math.round((1 - CENSUS_HALL_TOWN_TIER_UPGRADE_GOLD_COST_MULT) * 100);

/** What the upgrade takes and what it risks, one short line each. */
export const townTierUpgradeConsequences = (input: {
  currentTier: NonNullable<Tile["town"]>["populationTier"];
  quote: TownGrowthUpgradeView;
  hasCensusHall: boolean;
  currentBiota: Need | undefined;
  shortfall: NextTierBiotaShortfall | undefined;
}): string[] => [
  `${input.quote.goldCost} coin${input.hasCensusHall ? ` (Census Hall −${CENSUS_HALL_DISCOUNT_PERCENT}%)` : ""}`,
  "1 more FOOD slot, for good",
  ...(input.shortfall ? [upgradeBiotaWarning(input.currentTier, input.quote.targetTier, input.currentBiota, input.shortfall)] : [])
];

export type TownTierUpgradeSheet = Omit<BreakPactSheetOptions, "onConfirm"> & {
  /** The biota forecast the sheet shows, kept for the result marker (the player update after the upgrade lags it). */
  shortfall: NextTierBiotaShortfall | undefined;
};

/** The sheet's contents for `town`, or undefined when it has no upgrade to offer. */
export const townTierUpgradeConfirmSheet = (state: ConfirmState, town: Tile): TownTierUpgradeSheet | undefined => {
  const quote = townGrowthUpgradeQuote(state.tiles, town, state.me);
  if (!quote || !town.town) return undefined;
  const townKey = `${town.x},${town.y}`;
  const shortfall = townNextTierBiotaShortfall(state, town, quote.targetTier);
  const current = state.manpowerBreakdown.biotaTowns?.find((entry) => entry.tileKey === townKey);
  const targetLabel = displayTownPopulationTierLabel(quote.targetTier);
  return {
    title: `Upgrade ${town.town.name ?? displayTownPopulationTierLabel(town.town.populationTier)} to ${targetLabel}?`,
    subtitle: `At (${town.x}, ${town.y}).`,
    consequences: townTierUpgradeConsequences({
      currentTier: town.town.populationTier,
      quote,
      hasCensusHall: townHasActiveCensusHall(state.tiles, town, state.me),
      currentBiota: current ? { received: current.received, needed: current.needed } : undefined,
      shortfall
    }),
    confirmLabel: "Upgrade",
    sheetId: "town-tier-upgrade",
    shortfall
  };
};

// Its own sheet slot: another flow's confirm (break pact, remove structure) never silently closes this one.
const upgradeSheet = createConfirmSheet();

export type TownTierUpgradeConfirmInput = {
  state: ConfirmState;
  town: Tile;
  currentTile: () => Tile | undefined;
  /** Sends the upgrade for the town as it is now, with the biota forecast the player confirmed. */
  send: (town: Tile, shortfall: NextTierBiotaShortfall | undefined) => void;
  show?: (options: BreakPactSheetOptions) => boolean;
};

/**
 * Shows the confirm sheet. On Upgrade it re-reads the town: nothing is sent if it changed tier or owner, and if the
 * price or the risks changed meanwhile (a Census Hall finished or was lost, biota moved) the sheet is shown again with
 * the new figures instead. Returns false when no sheet could be shown; the caller must then not send.
 */
export const confirmTownTierUpgrade = (input: TownTierUpgradeConfirmInput): boolean => {
  const sheet = townTierUpgradeConfirmSheet(input.state, input.town);
  if (!sheet) return false;
  const { shortfall, ...options } = sheet;
  const askedTier = input.town.town?.populationTier;
  return (input.show ?? upgradeSheet.show)({
    ...options,
    onConfirm: () => {
      const now = input.currentTile();
      if (!now || now.town?.populationTier !== askedTier || now.ownerId !== input.town.ownerId) return;
      const fresh = townTierUpgradeConfirmSheet(input.state, now);
      if (!fresh) return;
      if (fresh.consequences.join("\n") !== options.consequences.join("\n")) {
        confirmTownTierUpgrade({ ...input, town: now });
        return;
      }
      input.send(now, shortfall);
    }
  });
};
