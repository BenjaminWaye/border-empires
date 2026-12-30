// Asks before a town tier upgrade is sent. Playtest Run 7: the upgrade went out
// on one tap, so players paid coin and a FOOD slot and fell into Unruly with no
// warning. The sheet lists what the upgrade takes (coin after any Census Hall
// discount, one more FOOD slot for good) and, when the next tier would be short
// of sedative biota, the Unruly penalty the town screen also shows.
import { CENSUS_HALL_TOWN_TIER_UPGRADE_GOLD_COST_MULT, townTierUpgradeGoldCost, type TownGrowthUpgradeTier } from "@border-empires/shared";
import { townUpkeepPerDay } from "@border-empires/game-domain";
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
  quote: { targetTier: TownGrowthUpgradeTier; goldCost: number };
  hasCensusHall: boolean;
  currentBiota: Need | undefined;
  shortfall: NextTierBiotaShortfall | undefined;
  /** The town's population isn't loaded, so its eligibility can't be shown; the server still checks it. */
  populationUnknown?: boolean;
}): string[] => [
  `${input.quote.goldCost} coin${input.hasCensusHall ? ` (Census Hall −${CENSUS_HALL_DISCOUNT_PERCENT}%)` : ""}`,
  // What the bigger town costs from then on, before the coin is spent.
  `Upkeep ${townUpkeepPerDay(input.currentTier)} → ${townUpkeepPerDay(input.quote.targetTier)} coin a day`,
  "1 more FOOD slot, for good",
  ...(input.populationUnknown ? ["Population not loaded: the server checks it"] : []),
  ...(input.shortfall ? [upgradeBiotaWarning(input.currentTier, input.quote.targetTier, input.currentBiota, input.shortfall)] : [])
];

const NEXT_TIER: Partial<Record<NonNullable<Tile["town"]>["populationTier"], TownGrowthUpgradeTier>> = {
  SETTLEMENT: "TOWN",
  TOWN: "CITY",
  CITY: "GREAT_CITY",
  GREAT_CITY: "METROPOLIS"
};

export type TownTierUpgradeSheet = Omit<BreakPactSheetOptions, "onConfirm"> & {
  /** The biota forecast the sheet shows, kept for the result marker (the player update after the upgrade lags it). */
  shortfall: NextTierBiotaShortfall | undefined;
};

/**
 * The sheet's contents for `town`, or undefined when it is not a town with a next tier. A town whose population isn't
 * loaded (a partial summary) still gets a sheet: the price needs only the tier and the Census Hall.
 */
export const townTierUpgradeConfirmSheet = (state: ConfirmState, town: Tile): TownTierUpgradeSheet | undefined => {
  if (!town.town) return undefined;
  const hasCensusHall = townHasActiveCensusHall(state.tiles, town, state.me);
  const loaded = townGrowthUpgradeQuote(state.tiles, town, state.me);
  const targetTier = loaded?.targetTier ?? NEXT_TIER[town.town.populationTier];
  if (!targetTier) return undefined;
  const quote = loaded ?? { targetTier, goldCost: townTierUpgradeGoldCost(targetTier, hasCensusHall) };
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
      hasCensusHall,
      currentBiota: current ? { received: current.received, needed: current.needed } : undefined,
      shortfall,
      populationUnknown: !loaded
    }),
    confirmLabel: "Upgrade",
    sheetId: "town-tier-upgrade",
    shortfall
  };
};

// Its own sheet slot: another flow's confirm (break pact, remove structure) never silently closes this one, and
// opening it backs out of any other open sheet (with its onCancel) rather than stacking over it.
const upgradeSheet = createConfirmSheet({ closeOthersOnShow: true });

export type TownTierUpgradeConfirmInput = {
  state: ConfirmState;
  town: Tile;
  currentTile: () => Tile | undefined;
  /** Sends the upgrade for the town as it is now, with the biota forecast the player confirmed. */
  send: (town: Tile, shortfall: NextTierBiotaShortfall | undefined) => void;
  show?: (options: BreakPactSheetOptions) => boolean;
};

/** The same sheet for a town grown enough but short of coin or a FOOD slot: what is missing, then what it takes. Sends nothing. */
export const showTownTierUpgradeBlocked = (state: ConfirmState, town: Tile, missing: string): boolean => {
  const sheet = townTierUpgradeConfirmSheet(state, town);
  if (!sheet) return false;
  return upgradeSheet.show({
    title: `${town.town?.name ?? "This town"} can't upgrade yet`,
    subtitle: `${missing}.`,
    consequences: sheet.consequences,
    confirmLabel: "OK",
    sheetId: "town-tier-upgrade-blocked",
    onConfirm: () => undefined
  });
};

/** Said instead of closing silently when the town is no longer the one the player asked about. */
export const TOWN_CHANGED_TITLE = "Town changed";

const showTownChanged = (input: TownTierUpgradeConfirmInput): boolean =>
  (input.show ?? upgradeSheet.show)({
    title: TOWN_CHANGED_TITLE,
    subtitle: "Check again.",
    consequences: [],
    confirmLabel: "OK",
    sheetId: "town-tier-upgrade-changed",
    onConfirm: () => undefined
  });

/**
 * Shows the confirm sheet. On Upgrade it re-reads the town: if it changed tier or owner, or has no upgrade any more,
 * nothing is sent and the player is told; if the price or the risks changed meanwhile (a Census Hall finished or was
 * lost, biota moved) the sheet is shown again with the new figures. Returns false only when no sheet could be shown
 * at all; the caller must then not send.
 */
export const confirmTownTierUpgrade = (input: TownTierUpgradeConfirmInput): boolean => {
  const sheet = townTierUpgradeConfirmSheet(input.state, input.town);
  if (!sheet) return showTownChanged(input);
  const { shortfall, ...options } = sheet;
  const askedTier = input.town.town?.populationTier;
  return (input.show ?? upgradeSheet.show)({
    ...options,
    onConfirm: () => {
      const now = input.currentTile();
      const fresh = now && now.town?.populationTier === askedTier && now.ownerId === input.town.ownerId ? townTierUpgradeConfirmSheet(input.state, now) : undefined;
      if (!now || !fresh) {
        showTownChanged(input);
        return;
      }
      if (fresh.consequences.join("\n") !== options.consequences.join("\n")) {
        confirmTownTierUpgrade({ ...input, town: now });
        return;
      }
      input.send(now, shortfall);
    }
  });
};
