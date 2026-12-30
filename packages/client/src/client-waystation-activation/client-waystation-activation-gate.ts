import { createPopupBlockedCheck, POPUP_PENDING_DASHBOARD_GRACE_MS, type PopupGateState } from "../client-map-unobstructed/client-popup-gate.js";
import { retireWaystationDiscoveryTip, type DiscoveryTipId } from "../client-discovery-tips/client-discovery-tips.js";
import { showWaystationActivationOverlay, type WaystationActivationInfo } from "./client-waystation-activation.js";
import { expectWaystationCard } from "./client-waystation-cosmetic-found.js";

// The activation popup shares z-index 32 with the Activity dashboard; see
// client-popup-gate.ts for why it waits until What's New is gone.

export type WaystationPopupGateState = PopupGateState & { discoveryTipQueue?: DiscoveryTipId[]; authEmail?: string | null };

export const WAYSTATION_POPUP_PENDING_DASHBOARD_GRACE_MS = POPUP_PENDING_DASHBOARD_GRACE_MS;
const RECHECK_INTERVAL_MS = 400;

const gate = createPopupBlockedCheck();
let pendingInfo: WaystationActivationInfo | null = null;
let recheckTimer: ReturnType<typeof setTimeout> | null = null;

/** Test-only: drops any held popup and timers. */
export const resetWaystationPopupGateForTests = (): void => {
  pendingInfo = null;
  gate.reset();
  if (recheckTimer !== null) clearTimeout(recheckTimer);
  recheckTimer = null;
};

/** A reward card is waiting for What's New (or the tutorial) to close. */
export const isWaystationActivationPopupPending = (): boolean => pendingInfo !== null;

export const isWaystationPopupBlocked = (state: WaystationPopupGateState, nowMs: number = Date.now()): boolean => gate.isBlocked(state, nowMs);

const flush = (state: WaystationPopupGateState): void => {
  recheckTimer = null;
  if (!pendingInfo) return;
  if (isWaystationPopupBlocked(state)) {
    recheckTimer = setTimeout(() => flush(state), RECHECK_INTERVAL_MS);
    return;
  }
  const info = pendingInfo;
  pendingInfo = null;
  showWaystationActivationOverlay(info);
};

/**
 * Shows the activation popup now, or holds it (latest wins, matching how a
 * second popup replaces the first) until the dashboard/lobby is gone.
 */
export const showWaystationActivationOverlayWhenClear = (granted: WaystationActivationInfo, state: WaystationPopupGateState): void => {
  const info: WaystationActivationInfo = { ...granted, popupBlocked: () => isWaystationPopupBlocked(state) };
  // The Activated card answers the Discovered tip: drop a tip still queued so it can't show after the card.
  retireWaystationDiscoveryTip(state.discoveryTipQueue, state.authEmail);
  expectWaystationCard(info.x, info.y); // a cosmetic found in this waystation waits for its card
  if (!isWaystationPopupBlocked(state)) {
    showWaystationActivationOverlay(info);
    return;
  }
  pendingInfo = info;
  if (recheckTimer === null) recheckTimer = setTimeout(() => flush(state), RECHECK_INTERVAL_MS);
};
