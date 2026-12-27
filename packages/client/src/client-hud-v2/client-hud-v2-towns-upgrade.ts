// Which towns on the Towns screen can move up a tier now. Built from the town screen's own upgrade action, so the
// coin and FOOD slot checks can't differ between the two. The price and any Unruly risk are in the confirm sheet it opens.

import { escapeHtml as esc } from "../client-duke-panel/client-duke-escape.js";
import { displayTownPopulationTierLabel } from "../client-town-growth/client-town-growth.js";
import { townGrowthUpgradeQuote } from "../client-town-growth/client-town-growth-quote.js";
import { townGrowthActionForUpgrade } from "../client-tile-action-logic/client-tile-action-town-growth.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

export type TownsUpgrade = {
  /** The tier it would become: "Great City". */
  tier: string;
  /** Grown enough, but short of coin or a FOOD slot: what is missing. */
  blocked?: string;
};

/** The town's upgrade once its population has reached the next tier; undefined before that, or while ungarrisoned. */
export const townsUpgradeFor = (state: ClientState, tile: Tile | undefined): TownsUpgrade | undefined => {
  if (!tile?.town || tile.ownerId !== state.me || tile.ownershipState !== "SETTLED") return undefined;
  const quote = townGrowthUpgradeQuote(state.tiles, tile, state.me);
  const action = townGrowthActionForUpgrade(state, quote, tile);
  if (!quote || !action) return undefined;
  const tier = displayTownPopulationTierLabel(quote.targetTier);
  return action.disabled ? { tier, blocked: action.disabledReason ?? "Not available yet" } : { tier };
};

/** The button beside a town's focus icons; it opens the upgrade's confirm sheet. */
export const townsUpgradeHtml = (key: string, townName: string, upgrade: TownsUpgrade | undefined): string => {
  if (!upgrade) return "";
  const title = upgrade.blocked ? `${townName} can't upgrade to ${upgrade.tier} yet: ${upgrade.blocked}` : `Upgrade ${townName} to ${upgrade.tier}`;
  return `<button type="button" class="v2lu${upgrade.blocked ? " v2lu-blocked" : ""}" data-v2-towns-upgrade="${key}" title="${esc(title)}" aria-label="${esc(title)}"><span aria-hidden="true">▲</span> ${esc(upgrade.tier)}</button>`;
};

/** Header count of the towns that can upgrade right now. */
export const townsUpgradeCountHtml = (upgrades: Iterable<TownsUpgrade>): string => {
  let ready = 0;
  for (const upgrade of upgrades) if (!upgrade.blocked) ready += 1;
  return ready > 0 ? `<span class="v2s-meta v2lu-count"><b>${ready}</b> can upgrade</span>` : "";
};
