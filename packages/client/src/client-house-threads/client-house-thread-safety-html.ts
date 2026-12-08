import { HOUSE_MESSAGE_CONDUCT_NOTE, HOUSE_REPORT_REASON_LABELS, HOUSE_REPORT_REASONS } from "@border-empires/shared";

import type { HouseThreadView } from "./client-house-thread-state.js";

// Safety controls in a House thread (house-safety.ts in shared): Report and Block / Unblock above the thread, a
// flag on each of the other House's messages, the reason picker a report opens, and the conduct line under the
// composer. Store review (App Store 1.2, Google Play UGC) asks for all three beside player messages.

/** The flag on one of the other House's messages. */
export const houseMessageReportButtonHtml = (entryId: number): string =>
  `<button type="button" class="v2h-flag" data-v2-thread-report-entry="${entryId}" aria-label="Report message" title="Report message">⚑</button>`;

/** Report and Block above the thread; the reason picker in their place while a report is being made. */
export const houseThreadSafetyHtml = (view: HouseThreadView | undefined): string => {
  if (!view) return "";
  if (view.reportFor) {
    const what = view.reportFor.entryId === undefined ? "House" : "message";
    const reasons = HOUSE_REPORT_REASONS.map((reason) =>
      `<button type="button" class="v2s-btn v2s-btn-sm" data-v2-thread-report-reason="${reason}">${HOUSE_REPORT_REASON_LABELS[reason]}</button>`).join("");
    // A blocked House stays marked while a report is being made (review 2026-12-07).
    const blocked = view.blockedByMe ? `<span class="v2h-safety-state">Blocked</span>` : "";
    return `<div class="v2h-safety v2h-report-pick" role="group" aria-label="Report ${what}">${blocked}<span class="v2h-safety-label">Report ${what}:</span>${reasons}<button type="button" class="v2s-btn v2s-btn-sm" data-v2-thread-report-cancel>Cancel</button></div>`;
  }
  // Blocked: the state leads the row, beside the Unblock that undoes it (review 2026-12-07: it sat under an empty thread).
  const state = view.blockedByMe ? `<span class="v2h-safety-state">Blocked</span>` : "";
  return `<div class="v2h-safety">${state}
    <button type="button" class="v2s-btn v2s-btn-sm" data-v2-thread-report>Report</button>
    <button type="button" class="v2s-btn v2s-btn-sm" data-v2-thread-block="${view.blockedByMe ? "off" : "on"}" aria-pressed="${view.blockedByMe === true}">${view.blockedByMe ? "Unblock" : "Block"}</button>
  </div>`;
};

/** Under the composer, or under the reason it's hidden. */
export const HOUSE_THREAD_CONDUCT_HTML = `<p class="v2h-conduct">${HOUSE_MESSAGE_CONDUCT_NOTE} <a href="/terms.html" target="_blank" rel="noreferrer">Terms</a></p>`;
