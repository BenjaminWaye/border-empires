import { HOUSE_MESSAGE_MAX_LENGTH, HOUSE_MESSAGE_YOU_BLOCKED_REASON, type HouseActivity, type HouseThreadEntry, type HouseThreadOfferKind } from "@border-empires/shared";

import { HOUSE_MESSAGE_CLIPPED_NOTE, houseMessageCountText } from "./client-house-thread-composer.js";
import { HOUSE_THREAD_CONDUCT_HTML, houseMessageReportButtonHtml } from "./client-house-thread-safety-html.js";
import type { HouseThreadView } from "./client-house-thread-state.js";

// Markup for per-House threads: the activity dot and unread count on a House card, the Messages tab in that
// House's deal, and the thread itself (messages, offers inline with their notes, and the composer).
// Everything a player typed is escaped; nothing here is markup from the wire.

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const ACTIVITY_LABEL: Record<HouseActivity, string> = { today: "Active today", week: "Active this week" };

/** The "active recently" dot; nothing when the House hasn't been seen this week. */
export const houseActivityDotHtml = (activity: HouseActivity | undefined): string =>
  activity ? `<span class="v2h-dot v2h-dot-${activity}" title="${ACTIVITY_LABEL[activity]}" role="img" aria-label="${ACTIVITY_LABEL[activity]}"></span>` : "";

/** A House card's marks: the activity dot and, when there are any, its unread messages. */
export const houseCardMarksHtml = (activity: HouseActivity | undefined, unread: number): string => {
  const count = unread > 0 ? `<span class="v2h-unread" aria-label="${unread} unread message${unread === 1 ? "" : "s"}">${unread > 99 ? "99+" : unread}</span>` : "";
  return activity || count ? `<span class="v2h-card-marks">${houseActivityDotHtml(activity)}${count}</span>` : "";
};

/**
 * On the deal, the Messages button; in the thread, "◁ Deal" back up to it. Review 2026-12-07: "◁ Deal" in the gold
 * primary fill read as the screen's main action, so it is now a back link like "◁ All empires".
 */
export const houseThreadTabHtml = (open: boolean, unread: number): string =>
  open
    ? `<button type="button" class="v2s-link v2h-back" data-v2-thread-toggle>◁ Deal</button>`
    : `<button type="button" class="v2s-btn v2s-btn-sm v2h-tab" data-v2-thread-toggle>Messages${unread > 0 ? ` · ${unread}` : ""}</button>`;

const OFFER_TEXT: Record<HouseThreadOfferKind, string> = { truce: "offered a truce", alliance: "offered an oath of fealty", trade: "offered a resource trade" };
/** An answer to an offer (first-15 r4, pt-diplomat: the thread never said the truce was accepted). */
const ANSWER_TEXT: Record<"accepted" | "declined", Record<HouseThreadOfferKind, string>> = {
  accepted: { truce: "accepted the truce", alliance: "accepted the oath of fealty", trade: "accepted the trade" },
  declined: { truce: "declined the truce", alliance: "declined the oath of fealty", trade: "declined the trade" }
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const pad = (n: number): string => String(n).padStart(2, "0");

/** "14:05" today, "Mon 14:05" before that (the viewer's local time). */
export const houseThreadTimeLabel = (at: number, nowMs: number): string => {
  const when = new Date(at);
  const now = new Date(nowMs);
  const time = `${pad(when.getHours())}:${pad(when.getMinutes())}`;
  return when.toDateString() === now.toDateString() ? time : `${WEEKDAYS[when.getDay()]} ${time}`;
};

type EntryInput = { me: string; nameOf: (id: string) => string; nowMs: number; canReport?: boolean | undefined };

const entryHtml = (entry: HouseThreadEntry, input: EntryInput): string => {
  const mine = entry.fromPlayerId === input.me;
  const who = mine ? "You" : input.nameOf(entry.fromPlayerId) || "Empire";
  const when = `<time class="v2h-time">${houseThreadTimeLabel(entry.at, input.nowMs)}</time>`;
  if (entry.kind === "accepted" || entry.kind === "declined") {
    return `<li class="v2h-offer v2h-answer-${entry.kind}"><span><b>${esc(who)}</b> ${ANSWER_TEXT[entry.kind][entry.offer ?? "truce"]}</span>${when}</li>`;
  }
  if (entry.kind === "offer") {
    const what = OFFER_TEXT[entry.offer ?? "truce"];
    const note = entry.text ? `<q class="v2h-offer-note">${esc(entry.text)}</q>` : "";
    return `<li class="v2h-offer"><span><b>${esc(who)}</b> ${what}</span>${note}${when}</li>`;
  }
  const flag = !mine && input.canReport ? houseMessageReportButtonHtml(entry.id) : "";
  return `<li class="v2h-msg ${mine ? "v2h-mine" : "v2h-theirs"}"><span class="v2h-text">${esc(entry.text ?? "")}</span>${when}${flag}</li>`;
};

/** Shown once your last letter has waited this long: a reply, from anyone, usually comes sooner. */
export const HOUSE_THREAD_AWAITING_MS = 60 * 60_000;

const ageLabel = (ms: number): string => {
  const hours = Math.floor(ms / 3_600_000);
  return hours >= 48 ? `${Math.floor(hours / 24)}d` : `${Math.max(1, hours)}h`;
};

/**
 * "No reply yet" under your own unanswered letters (playtest day 6: eleven letters to a liege over six days and the
 * thread said nothing). Worded the same for every House, so it never tells an AI House from a quiet human one.
 */
const awaitingReplyHtml = (view: HouseThreadView, me: string, nowMs: number): string => {
  // Blocking hides their replies from you, so your letters would only look unanswered.
  if (view.blockedByMe) return "";
  const { entries } = view;
  let waiting = 0;
  let lastLetterAt: number | undefined;
  for (let i = entries.length - 1; i >= 0 && entries[i]!.fromPlayerId === me; i -= 1) {
    if (entries[i]!.kind !== "message") continue;
    waiting += 1;
    lastLetterAt ??= entries[i]!.at;
  }
  // Timed from your newest letter, not a truce offer or answer sent after it.
  if (lastLetterAt === undefined || nowMs - lastLetterAt < HOUSE_THREAD_AWAITING_MS) return "";
  const age = ageLabel(nowMs - lastLetterAt);
  return `<p class="v2h-empty v2h-awaiting" data-v2-thread-awaiting>${waiting === 1 ? `No reply yet · sent ${age} ago` : `No reply to your last ${waiting} letters · ${age}`}</p>`;
};

/** The thread, oldest first; a note when it is empty or still loading. */
export const houseThreadListHtml = (view: HouseThreadView | undefined, input: EntryInput & { otherName: string }): string => {
  if (!view) return `<p class="v2h-empty">Loading…</p>`;
  // Blocked with nothing said: the "Blocked" line above the thread says it all (review 2026-12-07).
  if (view.entries.length === 0) return view.blockedByMe ? "" : `<p class="v2h-empty">No messages with ${esc(input.otherName)} yet.</p>`;
  return `<ol class="v2h-entries">${view.entries.map((entry) => entryHtml(entry, input)).join("")}</ol>${awaitingReplyHtml(view, input.me, input.nowMs)}`;
};

/**
 * The input, or the one line saying why there is none (an AI House, a guest viewer, a block); then the conduct line.
 * `blockShownAbove`: the safety row already says "Blocked" beside Unblock, so "You blocked this House." isn't repeated;
 * any other reason (a guest viewer who also blocked) still shows.
 */
export const houseThreadComposerHtml = (view: HouseThreadView | undefined, blockShownAbove = false): string => {
  if (!view) return "";
  if (!view.canMessage && view.blockedByMe && blockShownAbove && view.blockedReason === HOUSE_MESSAGE_YOU_BLOCKED_REASON) return HOUSE_THREAD_CONDUCT_HTML;
  if (!view.canMessage) return `<p class="v2h-blocked">${esc(view.blockedReason ?? "You can't message this House.")}</p>${HOUSE_THREAD_CONDUCT_HTML}`;
  return `<form class="v2h-composer" data-v2-thread-form>
    <textarea id="v2h-input" class="v2h-input" rows="2" maxlength="${HOUSE_MESSAGE_MAX_LENGTH}" placeholder="Message" aria-label="Message" aria-describedby="v2h-count"></textarea>
    <span class="v2h-send-col"><span class="v2h-count" id="v2h-count" data-v2-thread-count>${houseMessageCountText(0)}</span><button type="submit" class="v2s-btn v2s-btn-primary v2s-btn-sm" data-v2-thread-send>Send</button></span>
  </form><p class="v2h-clip" role="status" data-v2-thread-clip hidden>${HOUSE_MESSAGE_CLIPPED_NOTE}</p>${HOUSE_THREAD_CONDUCT_HTML}`;
};

/** Why the last message didn't go, or how the last report went, under the composer. */
export const houseThreadStatusHtml = (view: HouseThreadView | undefined): string => {
  if (view?.refusal) return `<p class="v2h-refusal" role="alert">${esc(view.refusal)}</p>`;
  return view?.notice ? `<p class="v2h-notice" role="status">${esc(view.notice)}</p>` : "";
};

/** The thread's frame inside the deal view; its parts are filled by id. */
export const HOUSE_THREAD_SKELETON = `<div id="v2h-safety"></div><div class="v2h-list" id="v2h-list"></div><div id="v2h-status"></div><div id="v2h-composer"></div>`;
