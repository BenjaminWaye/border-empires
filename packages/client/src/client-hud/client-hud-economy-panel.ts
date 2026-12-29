import { bindResourceTradeButtons } from "./client-hud-resource-trade-button.js";
import type { CounterOfferDeps } from "../client-alliance/client-alliance-counter-offer.js";
import { RELAY_BEACON_FREE_FOOD_SLOT_COUNT, relayBeaconFreeFoodSlotCountFor, wrappedChebyshevDistance } from "@border-empires/shared";
// Builds the classic Economy panel from client state. Split out of
// client-hud.ts, which is over the file-line cap.

import { focusCameraOnTile } from "../client-activity-dashboard/client-activity-dashboard-center.js";
import { strategicResourceKeyForTile } from "../client-map-display.js";
import { renderEconomyPanelHtml } from "../client-economy-html/client-economy-html.js";
import type { EconomyFocusKey } from "../client-economy-model.js";
import type { Tile } from "../client-types.js";
import type { ClientState } from "../client-state/client-state.js";

export type HudEconomyPanelDeps = {
  prettyToken: (token: string) => string;
  resourceIconHtml: (key: string) => string;
  rateToneClass: (value: number) => string;
  resourceLabel: (resource: string) => string;
  economicStructureName: (structureType: string) => string;
  hasRevealedResourceCategory: (
    category: "FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE",
    techIds: readonly string[],
    techCatalog: ClientState["techCatalog"]
  ) => boolean;
};

export const hudEconomyPanelHtml = (state: ClientState, deps: HudEconomyPanelDeps): string => {
  return renderEconomyPanelHtml({
    focus: state.economyFocus,
    gold: state.gold,
    me: state.me,
    freeRelayBeaconCount: relayBeaconFreeFoodSlotCountFor(state.domainIds, RELAY_BEACON_FREE_FOOD_SLOT_COUNT),
    incomePerMinute: state.incomePerMinute,
    strategicResources: state.strategicResources,
    storageCap: state.storageCap,
    strategicProductionPerMinute: state.strategicProductionPerMinute,
    resourceSlots: state.resourceSlots,
    ...(state.manpowerBreakdown.biotaTowns ? { biotaTowns: state.manpowerBreakdown.biotaTowns } : {}),
    commitments: { rows: state.resourceTradeAgreements, ownId: state.me, playerName: (id) => state.playerNames.get(id) },
    dormantStructures: state.dormantStructures,
    slotSourceNames: {
      domainName: (id) => state.domainCatalog.find((domain) => domain.id === id)?.name,
      playerName: (id) => state.playerNames.get(id)
    },
    economyBreakdown: state.economyBreakdown,
    upkeepPerMinute: state.upkeepPerMinute,
    upkeepLastTick: state.upkeepLastTick,
    activeRevealTargetsCount: state.activeRevealTargets.length,
    // Re-iterable view: the panel walks the tiles once per resource card, and a
    // bare values() iterator is spent after the first pass.
    tiles: { [Symbol.iterator]: () => state.tiles.values() },
    prettyToken: deps.prettyToken,
    resourceIconHtml: deps.resourceIconHtml,
    rateToneClass: deps.rateToneClass,
    resourceLabel: deps.resourceLabel,
    economicStructureName: deps.economicStructureName,
    isRevealed: (key) => deps.hasRevealedResourceCategory(key, state.techIds, state.techCatalog),
    knowsDeposit: (key) => nearestKnownDeposit(state, key) !== undefined
  });
};

export const nearestKnownDeposit = (state: ClientState, resource: string | undefined): Tile | undefined => {
  let best: Tile | undefined;
  let bestDistance = Infinity;
  for (const [key, tile] of state.tiles) {
    if (!state.discoveredTiles.has(key) || strategicResourceKeyForTile(tile) !== resource) continue;
    const distance = wrappedChebyshevDistance(state.camX, state.camY, tile.x, tile.y);
    if (distance < bestDistance) {
      best = tile;
      bestDistance = distance;
    }
  }
  return best;
};

type EconomyMapControls = Parameters<typeof focusCameraOnTile>[3] & {
  rerender: () => void;
  noDepositFound: (resource: string) => void;
  /** Wires Trade commitments' Review trade buttons (client-hud-resource-trade-button.ts). */
  reviewTrade?: Pick<CounterOfferDeps, "playerNameForOwner" | "sendGameMessage">;
};

export const bindHudEconomyPanelControls = (root: ParentNode, state: ClientState, deps: EconomyMapControls): void => {
  root.querySelectorAll<HTMLButtonElement>("[data-economy-lens]").forEach((btn) => {
    btn.onclick = () => {
      state.showResourceOverlay = true;
      state.showDiplomacyOverlay = false;
      state.activePanel = null;
      const resource = btn.dataset.economyLens;
      const deposit = resource ? nearestKnownDeposit(state, resource) : undefined;
      if (deposit) focusCameraOnTile(state, deposit.x, deposit.y, deps);
      else {
        if (resource) deps.noDepositFound(resource);
        deps.requestViewRefresh();
      }
      deps.rerender();
    };
  });
  root.querySelectorAll<HTMLButtonElement>("[data-economy-focus]").forEach((btn) => {
    btn.onclick = () => {
      const focus = btn.dataset.economyFocus as EconomyFocusKey | undefined;
      if (!focus) return;
      state.economyFocus = focus;
      deps.rerender();
    };
  });
  if (deps.reviewTrade) bindResourceTradeButtons(root, { ...deps.reviewTrade, state });
};
