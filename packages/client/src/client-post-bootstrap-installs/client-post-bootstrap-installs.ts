// End-of-bootstrap hooks that need the fully-assembled state + action flow but
// own no long-lived wiring of their own: the console debug helper for the
// season-end overlay, the tile-menu auto-settle checkbox, the v2 desktop HUD (default on), and the one-time
// landmass naming prompt. Lives here (not
// inline in client-bootstrap.ts) to keep that oversized file from growing.
import { installAutoImproveOptionBinding } from "../client-hud-v2/client-resource-improvement-action.js";
import { createOfferDockHold } from "../client-diplomacy-offer-dock/client-offer-dock-hold.js";
import type { ClientState } from "../client-state/client-state.js";
import { installAutoSettleSettingsBinding } from "../client-auto-settle-prompt/client-auto-settle-settings-ui.js";
import { installAutoSettleTileOptionBinding } from "../client-auto-settle-prompt/client-auto-settle-tile-option.js";
import { installDiscoveryTipCenterBinding, type DiscoveryTipCenterDeps } from "../client-discovery-tips/client-discovery-tip-center.js";
import { installDebugSeasonEndOverlay } from "../client-debug-season-end-overlay/client-debug-season-end-overlay.js";
import { createLandmassNamePrompt } from "../client-map-name-labels/client-landmass-name-prompt.js";
import { installHudV2 } from "../client-hud-v2/client-hud-v2.js";
import type { HudV2ActionFlow } from "../client-hud-v2/client-hud-v2-context.js";
import { installDiplomacyOfferDock } from "../client-diplomacy-offer-dock/client-diplomacy-offer-dock.js";
import { openCounterOfferScreen } from "../client-alliance/client-alliance-counter-offer.js";
import { handleMarchPickClick } from "../client-march-origin-picking/client-march-origin-picking.js";
import { tileKey } from "@border-empires/shared";
import { pushFeedEntry } from "../client-alerts/client-alerts.js";
import { installMarchInteraction } from "../client-march-interaction/client-march-interaction.js";
import { installSalvageTributeSheet } from "../client-salvage-tribute/client-salvage-tribute-sheet.js";
import { installWaystationActivation } from "../client-waystation-site/client-waystation-site.js";
import { installRefineryPickers } from "../client-refineries/refinery-picker-flow.js";
import type { createClientActionFlow } from "../client-action-flow.js";
import { createIdentityOwnerColor } from "../client-owner-colors/client-identity-owner-color.js";
import { installTownCaptureGarrison } from "../client-town-capture/client-town-capture-garrison.js";
import { installRelicCaptureGarrison } from "../client-relic-dialog/relic-capture-garrison.js";
import { isAfcModuleLandingPlaying } from "../client-afc-module-delivery/client-afc-module-delivery-detect.js";
import { createBriefingPendingCheck } from "../client-map-unobstructed/client-popup-gate.js";
import { installCosmeticWear } from "../client-waystation-activation/client-waystation-cosmetic-found.js";
import { setProfileEditOpen } from "../client-hud/client-hud-profile-edit-overlay.js";
import { scoutReportCardVisible } from "../client-scout-drone/client-scout-drone-hud.js";
import { installNoticeGate } from "../client-notice-gate/client-notice-gate.js";
import { installAiEnvoy } from "../client-ai-envoy/client-ai-envoy.js";

type PostBootstrapDeps = {
  state: ClientState;
  renderHud: () => void;
  sendGameMessage: (payload: unknown, message?: string) => boolean;
  setActivePanel: (panel: ClientState["activePanel"]) => void;
  actionFlow: HudV2ActionFlow & Pick<ReturnType<typeof createClientActionFlow>, "sendDevelopmentBuild" | "settleSelected">;
} & Pick<DiscoveryTipCenterDeps, "wrapX" | "wrapY" | "requestViewRefresh">;

export const installPostBootstrapHooks = ({ state, renderHud, sendGameMessage, setActivePanel, actionFlow, wrapX, wrapY, requestViewRefresh }: PostBootstrapDeps): void => {
  installDiscoveryTipCenterBinding({ state, wrapX, wrapY, requestViewRefresh, renderHud });
  // Town Captured and the other full-screen cards wait while a sheet or modal is open or the player is mid-tap.
  // The return briefing comes first: "Swear fealty" used to greet a player whose town had fallen overnight (2026-12-28).
  const briefing = createBriefingPendingCheck();
  // A flight report is read first too: an envoy opened over it in the first seconds of a visit (fast playtest run 13, pt-explorer).
  installNoticeGate(() => isAfcModuleLandingPlaying(state.afcModuleLandings) || state.activityDashboard.open || briefing.isPending(state.activityDashboard) || scoutReportCardVisible(state, Date.now()));
  installDebugSeasonEndOverlay(state, renderHud);
  installHudV2({ state, renderHud, requestViewRefresh, wrapX, wrapY, setActivePanel, sendGameMessage, actionFlow, ownerColor: createIdentityOwnerColor(state) }); // the HUD, desktop and phone layouts; crests keep identity colours under the Diplomacy lens
  // Incoming truce/alliance offers, answered in place -- held while the map loads and while the return
  // briefing (the Chronicle with what you lost) is pending or open, so losses are seen before any offer.
  const offerDockHeld = createOfferDockHold();
  installDiplomacyOfferDock({ state, sendGameMessage, isHeld: () => offerDockHeld(state),
    openCounter: (kind, requestId) => { openCounterOfferScreen(kind, requestId, { state, sendGameMessage, playerNameForOwner: (id) => (id ? state.playerNames.get(id) : undefined) }); } });
  // March To banner + pointer arrow, and dragging a march's destination (read by client-map-input.ts).
  installMarchInteraction({ state, renderHud, sendGameMessage: (payload) => sendGameMessage(payload, "Finish sign-in before changing a march."),
    pickTarget: (x, y) => handleMarchPickClick(state, x, y, "visible", { renderHud, keyFor: tileKey, sendGameMessage: (payload: unknown) => sendGameMessage(payload),
      pushFeed: (text) => pushFeedEntry(state, { text, type: "combat", severity: "info", at: Date.now() }) }) });
  installWaystationActivation(state, sendGameMessage);
  installAiEnvoy({ state, sendGameMessage, renderHud }); // a rival AI House's envoy on first contact, behind the notice gate
  installSalvageTributeSheet(state, sendGameMessage); // lets the map's salvage toasts open the ship-salvage popup
  // Refinery field / town pickers, opened from the tile menu and the map's "needs a field" toasts.
  installRefineryPickers({ state, sendGameMessage, buildRefinery: (payload, label) =>
    actionFlow.sendDevelopmentBuild(payload, () => undefined, { x: payload.x, y: payload.y, label, optimisticKind: payload.structureType }) });
  installAutoSettleSettingsBinding((payload) => sendGameMessage(payload, "Finish sign-in before changing auto-garrison."));
  installAutoSettleTileOptionBinding(state, (payload) => sendGameMessage(payload, "Finish sign-in before changing auto-garrison."));
  installTownCaptureGarrison(state, actionFlow.settleSelected); // the capture card's Garrison now
  installCosmeticWear({ // the Waystation card's Wear
    openCrests: (crest) => { setProfileEditOpen(true, crest); renderHud(); },
    send: (payload) => { sendGameMessage(payload, "Finish sign-in before changing a cosmetic."); }
  });
  installRelicCaptureGarrison(state, actionFlow.settleSelected, requestViewRefresh); // the relic card's Garrison now
  installAutoImproveOptionBinding(state, (payload) => sendGameMessage(payload, "Finish sign-in before changing auto-improve."));
  // One-time "name this landmass" prompt once the player garrisons a whole landmass (throttled inside).
  const landmassNamePrompt = createLandmassNamePrompt({ state, sendGameMessage });
  setInterval(() => landmassNamePrompt.tick(performance.now()), 1_000);
};
