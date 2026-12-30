// When the House Charges bubble steps aside. The docked "0/2" cards (and their "Showing: …" note) sit at the
// map's left edge, where they drew over the tile sheet's title and primary button, the Expansion-queued
// popup's Center button and the Build list (playtest 2026-11-26). While any of those is open the bubble
// hides, without counting the deal as handled; it comes back once they close.
// First-15 playtest (2026-11-28): it also drew over the open Tracker list (the bubble is body-level, so it paints
// over all of #hud), over a "Change empire?" confirm sheet and under/over the Town Captured card. It now also
// steps aside for those: the notice gate's modals (client-notice-gate.ts), the open Tracker list and any
// full-screen card, on screen or waiting.
import type { ClientState } from "../client-state/client-state.js";
import { mapSheetOpen, noticeModalOpen } from "../client-notice-gate/client-notice-gate.js";
import { activeFullscreenCard, queuedFullscreenCardCount } from "../client-fullscreen-card-queue/client-fullscreen-card-queue.js";

/** The open Tracker list, which the bubble must never draw over. */
const TRACKER_LIST_SELECTOR = ".hud-v2-tracker .v2c-track-line-open";

type MapWorkState = Pick<ClientState, "outgoingMusterAttacksByTile" | "crystalTargeting" | "aetherWallTargeting" | "marchOriginPicking" | "musterMarchTargeting" | "scoutDronePicking">;

/** True while the player's own strikes on someone are under way. */
export const ownFightUnderWay = (state: Pick<ClientState, "outgoingMusterAttacksByTile">, nowMs: number): boolean =>
  [...state.outgoingMusterAttacksByTile.values()].some((strike) => !strike.isExpand && strike.resolvesAt > nowMs);

/** Busy on the map itself: picking a tile, or watching a fight. The cards sat on the very City under attack, twice (playtest 2026-12-30). */
export const busyOnMap = (state: MapWorkState, nowMs: number): boolean =>
  state.crystalTargeting.active || state.aetherWallTargeting.active || state.marchOriginPicking.active ||
  state.musterMarchTargeting.active || state.scoutDronePicking.active || ownFightUnderWay(state, nowMs);

const shownInline = (el: HTMLElement | null): boolean => el !== null && el.style.display !== "" && el.style.display !== "none";

/** True while a sheet, popup or modal the bubble would cover is open. */
export const houseChargesBubbleCovered = (doc: Document, state?: MapWorkState): boolean =>
  (state !== undefined && busyOnMap(state, Date.now())) ||
  doc.querySelector(TRACKER_LIST_SELECTOR) !== null ||
  shownInline(doc.getElementById("capture-card")) ||
  mapSheetOpen(doc) ||
  noticeModalOpen(doc) ||
  activeFullscreenCard() !== undefined ||
  queuedFullscreenCardCount() > 0;
