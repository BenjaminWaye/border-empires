// The Integrity drop tip: a small dropdown under the ribbon's Integrity chip
// that says how far Integrity fell and why (client-integrity-drop/). It
// replaced the warn alert card (owner, 2026-12-02: the card over the map
// "looks ugly"). It lives in its own element beside the bar (#hud-v2-integrity-tip),
// so the bar's frequent rewrites never rebuild it, and is pinned under the chip
// by measuring it. It stays up for INTEGRITY_TIP_MS of time the player can see
// it (on the map, tab visible); tapping it opens the Integrity panel with weak
// tiles and holes highlighted (2D and 3D), as the alert card's Fix did.

import type { ClientState } from "../client-state/client-state.js";
import { watchingOwnFight } from "../client-house-charges/client-watching-fight.js";
import type { IntegrityDropNotice } from "../client-integrity-drop/client-integrity-drop-cause.js";
import { settleFreshPopup } from "../client-fresh-popup/client-fresh-popup.js";
import { noticePressRecent } from "../client-notice-gate/client-notice-gate.js";
import { escapeHtml } from "../client-duke-panel/client-duke-escape.js";
import "./client-hud-v2-integrity-tip.css";

export const INTEGRITY_TIP_MS = 12_000;
/** A drop the player never got to see in this long is old news; the panel's "Why it fell" card keeps it. */
export const INTEGRITY_TIP_STALE_MS = 10 * 60_000;
export const INTEGRITY_TIP_SLOT_ID = "hud-v2-integrity-tip";
const INTEGRITY_PANEL: ClientState["activePanel"] = "defensibility";

/** Per notice (keyed by its `at`): when the player first could see it, and whether they closed it. */
type TipTrack = { at: number | undefined; shownFrom: number | undefined; dismissed: boolean };
const track: TipTrack = { at: undefined, shownFrom: undefined, dismissed: false };

const trackFor = (notice: IntegrityDropNotice, t: TipTrack): TipTrack => {
  if (t.at !== notice.at) Object.assign(t, { at: notice.at, shownFrom: undefined, dismissed: false });
  return t;
};

export type TipContext = {
  readonly nowMs: number;
  /** On the map with the bar showing and the browser tab visible. */
  readonly canSee: boolean;
  readonly activePanel: ClientState["activePanel"];
  /** Picking a tile on the map: the tip covered the words that say what to tap (playtest 2026-12-31, pt-warlord). */
  readonly picking?: boolean;
  /** The player's strikes: the tip waits while one of their own fights is on the map. */
  readonly fights?: Pick<ClientState, "outgoingMusterAttacksByTile">;
};

/** Whether the tip shows this frame; starts its clock on the first frame the player can see it. */
export const integrityDropTipVisible = (notice: IntegrityDropNotice | undefined, ctx: TipContext, t: TipTrack = track): boolean => {
  if (!notice) return false;
  const tip = trackFor(notice, t);
  // The panel already shows the "Why it fell" card: the tip has done its job.
  if (ctx.activePanel === INTEGRITY_PANEL) tip.dismissed = true;
  if (tip.dismissed || !ctx.canSee || ctx.picking || watchingOwnFight(ctx.fights, ctx.nowMs)) return false;
  if (tip.shownFrom === undefined) {
    if (ctx.nowMs - notice.at >= INTEGRITY_TIP_STALE_MS) return false;
    tip.shownFrom = ctx.nowMs;
  }
  return ctx.nowMs - tip.shownFrom < INTEGRITY_TIP_MS;
};

/**
 * What the drop costs and what to do: "Now costs 3 coin a day · Take the hole". Three players saw only
 * "Hole at (x, y)" and never learned either (playtest 2026-12-30).
 */
export const integrityTipFix = (notice: IntegrityDropNotice): string => {
  const perDay = Math.round(-(notice.coinPerMinute ?? 0) * 1440);
  return `${perDay >= 1 ? `Now costs ${perDay} coin a day · ` : ""}${notice.fix}`;
};

export const integrityDropTipHtml = (notice: IntegrityDropNotice): string =>
  `<button type="button" class="hud-v2-integrity-tip" data-hud-v2-integrity-tip="open" aria-label="Integrity ${notice.fromPct}% to ${notice.toPct}%: ${escapeHtml(notice.cause)}. Open Integrity"><span class="hud-v2-integrity-tip-head">Integrity ${notice.fromPct}% → ${notice.toPct}%</span><span class="hud-v2-integrity-tip-cause">${escapeHtml(notice.cause)}</span><span class="hud-v2-integrity-tip-fix">${escapeHtml(integrityTipFix(notice))} ›</span></button><button type="button" class="hud-v2-integrity-tip-close" data-hud-v2-integrity-tip="close" aria-label="Dismiss">×</button>`;

/** Shows, pins or clears the tip; writes the markup only when the notice changes, so it is never rebuilt mid-show. */
export const syncIntegrityDropTip = (doc: Document, notice: IntegrityDropNotice | undefined, ctx: TipContext): void => {
  const slot = doc.getElementById(INTEGRITY_TIP_SLOT_ID);
  if (!slot) return;
  const chip = doc.querySelector<HTMLElement>('#hud-v2-bar [data-hud-v2-chip="integrity"]');
  const host = slot.parentElement;
  // It hangs over the ribbon: "Victory race" opened Integrity when it arrived under the finger (playtest 2026-12-30).
  const arriving = slot.hidden || slot.dataset.tipAt !== String(notice?.at);
  const show = Boolean(chip && host) && !(arriving && noticePressRecent(ctx.nowMs)) && integrityDropTipVisible(notice, ctx);
  const key = show && notice ? String(notice.at) : "";
  if (slot.dataset.tipAt !== key) {
    slot.innerHTML = show && notice ? integrityDropTipHtml(notice) : "";
    slot.dataset.tipAt = key;
  }
  if (show && arriving) settleFreshPopup(slot);
  slot.hidden = !show;
  if (!show || !chip || !host) return;
  const chipBox = chip.getBoundingClientRect();
  const hostBox = host.getBoundingClientRect();
  slot.style.top = `${Math.round(chipBox.bottom - hostBox.top + 8)}px`;
  slot.style.right = `${Math.round(hostBox.right - chipBox.right)}px`;
  slot.style.setProperty("--tip-arrow-right", `${Math.max(8, Math.round(chipBox.width / 2 - 6))}px`);
};

export type TipClickDeps = {
  readonly state: Pick<ClientState, "activePanel" | "showWeakDefensibility" | "integrityDropNotice">;
  readonly setActivePanel: (panel: ClientState["activePanel"]) => void;
  readonly requestViewRefresh: () => void;
  readonly renderHud: () => void;
};

/** Tip taps (desktop and phone): open the Integrity panel with weak tiles shown, never toggling it shut; or close. True when handled. */
export const integrityDropTipClick = (target: Element, deps: TipClickDeps, t: TipTrack = track): boolean => {
  const action = target.closest<HTMLElement>("[data-hud-v2-integrity-tip]")?.dataset.hudV2IntegrityTip;
  if (!action) return false;
  const notice = deps.state.integrityDropNotice;
  if (notice) trackFor(notice, t).dismissed = true;
  if (action === "open") {
    if (!deps.state.showWeakDefensibility) {
      deps.state.showWeakDefensibility = true; // the 2D and 3D map overlays redraw on the next view refresh
      deps.requestViewRefresh();
    }
    if (deps.state.activePanel !== INTEGRITY_PANEL) deps.setActivePanel(INTEGRITY_PANEL);
  }
  deps.renderHud();
  return true;
};
