// The Integrity drop tip: a small dropdown under the ribbon's Integrity chip
// that says how far Integrity fell and why (client-integrity-drop/). It
// replaced the warn alert card (owner, 2026-12-02: the card over the map
// "looks ugly"). It shows for INTEGRITY_TIP_MS after the drop; tapping it opens
// the Integrity panel, whose "Why it fell" card has the Take/Show buttons.

import type { IntegrityDropNotice } from "../client-integrity-drop/client-integrity-drop-cause.js";
import "./client-hud-v2-integrity-tip.css";

export const INTEGRITY_TIP_MS = 12_000;

/** The `at` of the notice the player already opened or dismissed. */
let dismissedAt: number | undefined;

export const dismissIntegrityDropTip = (notice: IntegrityDropNotice | undefined): void => {
  if (notice) dismissedAt = notice.at;
};

export const integrityDropTipHtml = (
  notice: IntegrityDropNotice | undefined,
  nowMs: number,
  dismissed: number | undefined = dismissedAt
): string => {
  if (!notice || notice.at === dismissed) return "";
  if (nowMs < notice.at || nowMs - notice.at >= INTEGRITY_TIP_MS) return "";
  return `<button type="button" class="hud-v2-integrity-tip" data-hud-v2-chip="integrity" role="status"><span class="hud-v2-integrity-tip-head">Integrity ${notice.fromPct}% → ${notice.toPct}%</span><span class="hud-v2-integrity-tip-cause">${notice.cause}</span></button>`;
};
