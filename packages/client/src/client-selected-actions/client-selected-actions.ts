import { stopRegionAttacks } from "../client-region-attack/client-region-attack.js";
import { cancelUnsentMusterTransits } from "../client-muster-transit/client-muster-transit.js";
import { gatewayBuildWirePayload } from "../client-queue-logic/client-queue-logic.js";
import { showVisibleActionWarning, type VisibleActionWarningDeps } from "../client-visible-action-warning.js";
import type { ClientState } from "../client-state/client-state.js";

const notifySelectedActionBlocked = (deps: SelectedActionDepsBase, title: string, detail: string): void => {
  showVisibleActionWarning(deps, title, detail, "error");
};
type SelectedActionDepsBase = VisibleActionWarningDeps;

export const hideTileActionMenu = (
  state: Pick<ClientState, "tileActionMenu">,
  tileActionMenuEl: HTMLElement
): void => {
  state.tileActionMenu.visible = false;
  state.tileActionMenu.bulkKeys = [];
  state.tileActionMenu.currentTileKey = "";
  state.tileActionMenu.activeTab = "overview";
  state.tileActionMenu.renderSignature = "";
  tileActionMenuEl.style.display = "none";
  tileActionMenuEl.innerHTML = "";
};

export const buildFortOnSelected = (
  state: Pick<ClientState, "selected" | "tiles">,
  deps: SelectedActionDepsBase & {
    keyFor: (x: number, y: number) => string;
    renderHud: () => void;
    sendGameMessage: (payload: unknown) => boolean;
  }
): void => {
  const selected = state.selected;
  if (!selected) {
    notifySelectedActionBlocked(deps, "Action blocked", "Select an owned border/dock tile first.");
    deps.renderHud();
    return;
  }
  if (state.tiles.get(deps.keyFor(selected.x, selected.y))?.fogged) {
    notifySelectedActionBlocked(deps, "Action blocked", "Selected tile is not currently visible.");
    deps.renderHud();
    return;
  }
  deps.sendGameMessage(gatewayBuildWirePayload({ type: "BUILD_STRUCTURE", x: selected.x, y: selected.y, structureType: "FORT" }));
};

export const settleSelected = (
  state: Pick<ClientState, "selected" | "tiles" | "me">,
  deps: SelectedActionDepsBase & {
    keyFor: (x: number, y: number) => string;
    renderHud: () => void;
    requestSettlement: (x: number, y: number) => boolean;
  }
): void => {
  const selected = state.selected;
  if (!selected) {
    notifySelectedActionBlocked(deps, "Garrison blocked", "Select a frontier tile first.");
    deps.renderHud();
    return;
  }
  const tile = state.tiles.get(deps.keyFor(selected.x, selected.y));
  if (!tile || tile.fogged || tile.ownerId !== state.me || tile.ownershipState !== "FRONTIER") {
    notifySelectedActionBlocked(deps, "Garrison blocked", "Selected tile is not one of your frontier tiles.");
    deps.renderHud();
    return;
  }
  if (!deps.requestSettlement(selected.x, selected.y)) return;
};

export const buildSiegeBatteryOnSelected = (
  state: Pick<ClientState, "selected" | "tiles">,
  deps: SelectedActionDepsBase & {
    keyFor: (x: number, y: number) => string;
    renderHud: () => void;
    sendGameMessage: (payload: unknown) => boolean;
  }
): void => {
  const selected = state.selected;
  if (!selected) {
    notifySelectedActionBlocked(deps, "Action blocked", "Select an owned border tile first.");
    deps.renderHud();
    return;
  }
  if (state.tiles.get(deps.keyFor(selected.x, selected.y))?.fogged) {
    notifySelectedActionBlocked(deps, "Action blocked", "Selected tile is not currently visible.");
    deps.renderHud();
    return;
  }
  deps.sendGameMessage(gatewayBuildWirePayload({ type: "BUILD_STRUCTURE", x: selected.x, y: selected.y, structureType: "SIEGE_BATTERY" }));
};

export const uncaptureSelected = (
  state: Pick<ClientState, "selected" | "tiles" | "me">,
  deps: SelectedActionDepsBase & {
    keyFor: (x: number, y: number) => string;
    renderHud: () => void;
    sendGameMessage: (payload: unknown) => boolean;
  }
): void => {
  const selected = state.selected;
  if (!selected) {
    notifySelectedActionBlocked(deps, "Action blocked", "Select one of your tiles to uncapture.");
    deps.renderHud();
    return;
  }
  const tile = state.tiles.get(deps.keyFor(selected.x, selected.y));
  if (!tile || tile.fogged || tile.ownerId !== state.me) {
    notifySelectedActionBlocked(deps, "Action blocked", tile?.fogged ? "Selected tile is not currently visible." : "Selected tile is not owned by you.");
    deps.renderHud();
    return;
  }
  // Mirrors the sim's UNCAPTURE_AFC rejection (runtime-economic-structure-command-handlers.ts).
  if (tile.afc?.ownerId === state.me) {
    notifySelectedActionBlocked(deps, "Action blocked", "You cannot abandon your Automated Fabrication Complex.");
    deps.renderHud();
    return;
  }
  deps.sendGameMessage({ type: "UNCAPTURE_TILE", x: selected.x, y: selected.y });
};

export const cancelOngoingCapture = (
  state: Pick<
    ClientState,
    | "actionQueue"
    | "musterFlagPlanByTargetKey"
    | "launchFlagOrders"
    | "queuedTargetKeys"
    | "dragPreviewKeys"
    | "musterTransitByCommand"
    | "deferredAttackByCommand"
    | "actionInFlight"
    | "actionCurrent"
    | "actionTargetKey"
    | "capture"
    | "pendingMusterAttacks"
  >,
  sendGameMessage: (payload: unknown) => boolean,
  notify?: (message: string) => void
): void => {
  // Still just mustering (parked, nothing sent to the server yet): drop
  // the most-recently-queued target so the flag stops waiting on it. The
  // flag itself, and any manpower already staged on it, is left alone;
  // "Clear Muster" (a separate tile action) is how a player drains it
  // entirely. No banner shows a parked attack any more (only its flag's
  // badge), so say so -- Esc also closes menus, and a silent cancel there
  // reads as the attack vanishing.
  if (!state.capture && state.pendingMusterAttacks.length > 0) {
    stopRegionAttacks(state);
    const dropped = state.pendingMusterAttacks[state.pendingMusterAttacks.length - 1]!;
    state.pendingMusterAttacks = state.pendingMusterAttacks.slice(0, -1);
    // processPendingMusterAttacks only unwatches when it empties the list
    // itself, and it doesn't run at all once the list is empty.
    if (state.pendingMusterAttacks.length === 0) sendGameMessage({ type: "UNWATCH_MUSTER" });
    notify?.(`Queued attack on (${dropped.targetX}, ${dropped.targetY}) cancelled`);
    return;
  }
  // Only something already sent can be locked on the server. Esc runs this
  // on every press (closing a menu included), and a CANCEL_CAPTURE with
  // nothing to cancel comes back as a NO_ACTIVE_CAPTURE error that runs the
  // whole server-error path (view refresh, optimistic rollback).
  // Attacks the server already locked have left the dispatch slot
  // (client-detached-attacks.ts) and are deliberately not covered here: the
  // server's CANCEL_CAPTURE drops every lock the player holds, and Esc runs
  // on every press (closing a menu included), so counting them would cancel
  // all of a player's running attacks whenever they closed a menu.
  const serverMayHoldCapture = state.capture !== undefined || state.actionInFlight || state.actionCurrent !== undefined;
  // Esc also closes menus: only a press that cancels something calls off a region attack's follow-ups.
  if (serverMayHoldCapture || state.actionQueue.length > 0 || state.deferredAttackByCommand.size > 0) stopRegionAttacks(state);
  state.actionQueue.length = 0;
  state.queuedTargetKeys.clear();
  // Flag spots and orders chosen for the cancelled attacks go with them.
  state.musterFlagPlanByTargetKey.clear();
  // Orders still tied to a target go with its attack; a flag whose attack has already left keeps its orders.
  for (const key of [...state.launchFlagOrders.keys()]) if (key.startsWith("target:")) state.launchFlagOrders.delete(key);
  state.dragPreviewKeys.clear();
  // Muster-fed attacks still marching (not yet sent to the server) are
  // purely local — cancel all of them immediately rather than just the
  // most recently armed one, since independent flags may each be at a
  // different point in their transit.
  if (cancelUnsentMusterTransits(state)) {
    state.capture = undefined;
    state.actionInFlight = false;
    state.actionCurrent = undefined;
    state.actionTargetKey = "";
  }
  // Anything already sent (a fired muster attack awaiting resolution, or
  // any other in-flight capture) is a real server-side lock — cancelled
  // via CANCEL_CAPTURE.
  if (serverMayHoldCapture) sendGameMessage({ type: "CANCEL_CAPTURE" });
};

// Hides the capture overlay for the currently-displayed instance without
// cancelling anything underneath it — the in-flight capture keeps resolving.
// (A still-parked muster attack has no banner to dismiss: it shows as a
// badge over its flag, client-muster-flag-badge.ts.)
export const dismissOngoingCapture = (state: Pick<ClientState, "capture" | "dismissedCaptureStartAt">): void => {
  state.dismissedCaptureStartAt = state.capture?.startAt;
};
