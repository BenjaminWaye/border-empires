// Which towns on the Towns screen can move up a tier now. Built from the town screen's own upgrade action, so the
// coin and FOOD slot checks can't differ between the two. The price and any Unruly risk are in the confirm sheet it opens.

import { escapeHtml as esc } from "../client-duke-panel/client-duke-escape.js";
import { displayTownPopulationTierLabel } from "../client-town-growth/client-town-growth.js";
import { townGrowthUpgradeQuote } from "../client-town-growth/client-town-growth-quote.js";
import { townGrowthActionForUpgrade } from "../client-tile-action-logic/client-tile-action-town-growth.js";
import { freeSlotsOf } from "../client-tile-action-logic/client-resource-slot-reason.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

export type TownsUpgrade = {
  /** The tier it would become: "Great City". */
  tier: string;
  goldCost: number;
  /** Confirmed here and sent; the town hasn't changed tier yet. */
  sent?: true;
  /** Grown enough, but short of coin or a FOOD slot: what is missing. */
  blocked?: string;
};

/** How long a sent upgrade reads "Upgrading…" when no answer comes (a refusal, a lost connection). */
export const UPGRADE_SENT_MS = 8_000;

/**
 * Upgrades sent from the list, by town, until the town changes tier. The command names no tier, so a second press
 * before the first lands would buy the next tier up as well.
 */
const sentUpgrades = new Map<string, { fromTier: string; until: number }>();

export const markUpgradeSent = (tile: Tile, nowMs: number): void => {
  if (tile.town) sentUpgrades.set(`${tile.x},${tile.y}`, { fromTier: tile.town.populationTier, until: nowMs + UPGRADE_SENT_MS });
};

/** Forgets sent upgrades that landed or timed out; true when any did, so the list must be redrawn. */
export const settleSentUpgrades = (state: Pick<ClientState, "tiles" | "me">, nowMs: number): boolean => {
  let settled = false;
  for (const [key, sent] of sentUpgrades) {
    const tile = state.tiles.get(key);
    if (nowMs < sent.until && tile?.ownerId === state.me && tile.town?.populationTier === sent.fromTier) continue;
    sentUpgrades.delete(key);
    settled = true;
  }
  return settled;
};

/** The town's upgrade once its population has reached the next tier; undefined before that, or while ungarrisoned. */
export const townsUpgradeFor = (state: ClientState, tile: Tile | undefined): TownsUpgrade | undefined => {
  if (!tile?.town || tile.ownerId !== state.me || tile.ownershipState !== "SETTLED") return undefined;
  const quote = townGrowthUpgradeQuote(state.tiles, tile, state.me);
  const action = townGrowthActionForUpgrade(state, quote, tile);
  if (!quote || !action) return undefined;
  const tier = displayTownPopulationTierLabel(quote.targetTier);
  const { goldCost } = quote;
  if (sentUpgrades.has(`${tile.x},${tile.y}`)) return { tier, goldCost, sent: true };
  return action.disabled ? { tier, goldCost, blocked: action.disabledReason ?? "Not available yet" } : { tier, goldCost };
};

/** The button beside a town's focus icons; it opens the upgrade's confirm sheet. */
export const townsUpgradeHtml = (key: string, townName: string, upgrade: TownsUpgrade | undefined): string => {
  if (!upgrade) return "";
  if (upgrade.sent) return `<button type="button" class="v2lu v2lu-blocked" data-v2-towns-upgrade="${key}" disabled>Upgrading…</button>`;
  const title = upgrade.blocked ? `${townName} can't upgrade to ${upgrade.tier} yet: ${upgrade.blocked}` : `Upgrade ${townName} to ${upgrade.tier}`;
  return `<button type="button" class="v2lu${upgrade.blocked ? " v2lu-blocked" : ""}" data-v2-towns-upgrade="${key}" title="${esc(title)}" aria-label="${esc(title)}"><span aria-hidden="true">▲</span> ${esc(upgrade.tier)}</button>`;
};

/** How many of these towns your coin and free FOOD slots cover together, cheapest first: each upgrade keeps a slot for good. */
export const affordableUpgradeCount = (upgrades: Iterable<TownsUpgrade>, state: Pick<ClientState, "gold" | "resourceSlots">): number => {
  const all = [...upgrades];
  const sent = all.filter((upgrade) => upgrade.sent);
  let coin = state.gold - sent.reduce((sum, upgrade) => sum + upgrade.goldCost, 0);
  let slots = freeSlotsOf(state.resourceSlots, "FOOD") - sent.length;
  let ready = 0;
  for (const { goldCost } of all.filter((upgrade) => !upgrade.sent && !upgrade.blocked).sort((a, b) => a.goldCost - b.goldCost)) {
    if (slots < 1 || coin < goldCost) break;
    slots -= 1;
    coin -= goldCost;
    ready += 1;
  }
  return ready;
};

/** "affordable", not "can upgrade": beside two upgrade buttons that read as a miscount (fast playtest run 14, pt-oldphone). */
export const townsUpgradeCountHtml = (ready: number): string =>
  ready > 0 ? `<span class="v2s-meta v2lu-count"><b>${ready}</b> ${ready === 1 ? "upgrade" : "upgrades"} affordable</span>` : "";
