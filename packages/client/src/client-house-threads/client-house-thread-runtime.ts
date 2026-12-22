import { DEPARTED_HOUSE_NAME, HOUSE_REPORT_REASONS, houseMessageRefusal, isDepartedHouseId, type HouseReportReason } from "@border-empires/shared";
import "./client-house-threads.css";

import { forgetWritten, writeHtml, type HudV2Deps } from "../client-hud-v2/client-hud-v2-context.js";
import {
  HOUSE_THREAD_SKELETON,
  houseThreadComposerHtml,
  houseThreadListHtml,
  houseThreadStatusHtml,
  houseThreadTabHtml
} from "./client-house-thread-html.js";
import { bindHouseMessageCount, houseMessageTooLong, syncHouseMessageCount } from "./client-house-thread-composer.js";
import { houseThreadSafetyHtml } from "./client-house-thread-safety-html.js";
import type { HouseThreadState } from "./client-house-thread-state.js";

// The Messages tab of a House's deal in Diplomacy (client-hud-v2-screens.ts hosts it). Opening the tab asks the
// gateway for the thread (HOUSE_THREAD_OPEN, which also marks it read); a House with unread messages opens on it.
// The composer is written once per thread so a repaint never wipes what the player is typing.

/** Unread counts and activity are refreshed this often while playing, and on opening Diplomacy after HOUSE_THREADS_SYNC_MIN_MS. */
export const HOUSE_THREADS_SYNC_EVERY_MS = 5 * 60_000;
export const HOUSE_THREADS_SYNC_MIN_MS = 30_000;

type SyncState = Pick<HudV2Deps["state"], "me" | "authSessionReady" | "serverSupportedMessageTypes"> & { houseThreads: HouseThreadState };

/** Asks for HOUSE_THREADS_SUMMARY when it is due; `opening` (the Diplomacy list) asks sooner. */
export const syncHouseThreads = (state: SyncState, send: HudV2Deps["sendGameMessage"], nowMs: number, opening = false): void => {
  if (!state.me || !state.authSessionReady || !state.serverSupportedMessageTypes.has("HOUSE_THREADS_SYNC")) return;
  const since = nowMs - state.houseThreads.syncedAt;
  if (since < (opening ? HOUSE_THREADS_SYNC_MIN_MS : HOUSE_THREADS_SYNC_EVERY_MS)) return;
  if (send({ type: "HOUSE_THREADS_SYNC" })) state.houseThreads.syncedAt = nowMs;
};

/** A House's name in its thread; one whose account was deleted reads "a departed House". */
export const houseNameFor = (names: ReadonlyMap<string, string>, playerId: string): string =>
  isDepartedHouseId(playerId) ? DEPARTED_HOUSE_NAME : names.get(playerId) ?? "";

const hostFor = (): { host: HTMLElement; body: HTMLElement } | undefined => {
  const host = document.getElementById("v2h-thread");
  const body = document.getElementById("v2s-body");
  return host && body ? { host, body } : undefined;
};

const isOpen = (): boolean => document.getElementById("v2s-body")?.classList.contains("v2d-thread-open") === true;

const setOpen = (deps: HudV2Deps, target: string, open: boolean): void => {
  const found = hostFor();
  if (!found) return;
  found.body.classList.toggle("v2d-thread-open", open);
  if (!open) return;
  deps.state.houseThreads.unread.delete(target);
  deps.sendGameMessage({ type: "HOUSE_THREAD_OPEN", targetPlayerId: target }, "Finish sign-in before reading messages.");
};

/** Back to the Diplomacy list: the body element stays, so the thread's scrolling must not. */
export const leaveHouseThread = (): void => document.getElementById("v2s-body")?.classList.remove("v2d-thread-open");

/** A House whose deal should open on its Messages tab (a first-contact card's "Write to them"); taken once. */
let openOnMessagesFor: string | undefined;

/** The next time this House's deal is drawn, it opens on the Messages tab. */
export const requestHouseThreadOpen = (playerId: string): void => {
  openOnMessagesFor = playerId;
};

const takeMessagesRequest = (target: string): boolean => {
  if (openOnMessagesFor !== target) return false;
  openOnMessagesFor = undefined;
  return true;
};

/** Draws the Messages tab and, while it is open, the thread. Called on every Diplomacy repaint of a deal. */
export const renderHouseThread = (deps: HudV2Deps, target: string): void => {
  const found = hostFor();
  if (!found) return;
  const { state } = deps;
  const threads = state.houseThreads;
  if (found.host.dataset.mountedFor !== target) {
    found.host.dataset.mountedFor = target;
    found.host.innerHTML = HOUSE_THREAD_SKELETON;
    forgetWritten("v2h-safety", "v2h-list", "v2h-status", "v2h-composer", "v2d-thread-tab");
    setOpen(deps, target, takeMessagesRequest(target) || (threads.unread.get(target) ?? 0) > 0);
  } else if (takeMessagesRequest(target) && !isOpen()) setOpen(deps, target, true);
  const open = isOpen();
  writeHtml("v2d-thread-tab", houseThreadTabHtml(open, threads.unread.get(target) ?? 0));
  if (!open) return;
  const view = threads.threads.get(target);
  const list = document.getElementById("v2h-list");
  const lastId = String(view?.entries.at(-1)?.id ?? "");
  const safety = safetyControlsFor(deps, target);
  writeHtml("v2h-safety", safety ? houseThreadSafetyHtml(view) : "");
  const listHtml = houseThreadListHtml(view, { me: state.me, otherName: houseNameFor(state.playerNames, target) || "this House", nameOf: (id) => houseNameFor(state.playerNames, id), nowMs: Date.now(), canReport: safety });
  writeHtml("v2h-list", listHtml);
  // Nothing in the list (a blocked House, nothing said): the panel shrinks to fit (client-house-threads.css).
  found.host.classList.toggle("v2h-thread-empty", listHtml === "");
  writeHtml("v2h-composer", houseThreadComposerHtml(view, safety));
  writeHtml("v2h-status", houseThreadStatusHtml(view));
  // A new entry scrolls the thread to its end, and a screen too short for the thread (a phone, with a truce or
  // oath row above it) to its foot, where the composer is (client-house-threads.css). After the composer is written: measured before it, a first open
  // stopped short of the foot and left the newest message behind the composer.
  if (list && list.dataset.lastId !== lastId) {
    list.dataset.lastId = lastId;
    list.scrollTop = list.scrollHeight;
    found.body.scrollTop = found.body.scrollHeight;
  }
  const input = document.getElementById("v2h-input") as HTMLTextAreaElement | null;
  if (input && view?.refusedText && !input.value) {
    input.value = view.refusedText;
    view.refusedText = undefined;
    syncHouseMessageCount(input);
  }
  if (input && !input.dataset.bound) {
    input.dataset.bound = "1";
    bindHouseMessageCount(input);
    // Enter sends; Shift+Enter is a space (messages are one line).
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.shiftKey) return;
      event.preventDefault();
      sendHouseMessage(deps, target);
    });
    input.closest("form")?.addEventListener("submit", (event) => event.preventDefault());
  }
  if (threads.readOwed === target) {
    threads.readOwed = undefined;
    deps.sendGameMessage({ type: "HOUSE_THREAD_READ", targetPlayerId: target });
  }
};

const sendHouseMessage = (deps: HudV2Deps, target: string): void => {
  const input = document.getElementById("v2h-input") as HTMLTextAreaElement | null;
  const view = deps.state.houseThreads.threads.get(target);
  if (!input || !view) return;
  const text = input.value;
  // Too long: the composer's own note already says how much to cut (Enter gets here past the disabled Send).
  if (!text.trim() || houseMessageTooLong(text.length)) return;
  // The gateway checks again; asking first keeps a refused message in the box without a round trip.
  const refusal = houseMessageRefusal(text);
  if (refusal) {
    view.refusal = refusal;
    writeHtml("v2h-status", houseThreadStatusHtml(view));
    return;
  }
  if (!deps.sendGameMessage({ type: "HOUSE_THREAD_SEND", targetPlayerId: target, text }, "Finish sign-in before sending messages.")) return;
  deps.state.houseThreads.pendingText.set(target, text);
  view.refusal = undefined;
  input.value = "";
  syncHouseMessageCount(input);
  writeHtml("v2h-status", "");
};

/** Report and Block show when the gateway takes them, for any House but a departed one. */
const safetyControlsFor = (deps: HudV2Deps, target: string): boolean =>
  !isDepartedHouseId(target) && deps.state.serverSupportedMessageTypes.has("HOUSE_BLOCK") && deps.state.serverSupportedMessageTypes.has("HOUSE_REPORT");

const REASONS: ReadonlySet<string> = new Set(HOUSE_REPORT_REASONS);

/** Report (a message's flag or the House), its reason picker, and Block / Unblock; true when handled. */
const houseSafetyClick = (deps: HudV2Deps, target: Element, dealTarget: string): boolean => {
  const view = deps.state.houseThreads.threads.get(dealTarget);
  if (!view) return false;
  const repaint = (): void => renderHouseThread(deps, dealTarget);
  const flag = target.closest<HTMLElement>("[data-v2-thread-report-entry]");
  if (flag || target.closest("[data-v2-thread-report]")) {
    const entryId = flag ? Number(flag.dataset.v2ThreadReportEntry) : undefined;
    view.reportFor = { entryId: Number.isInteger(entryId) ? entryId : undefined };
    view.notice = undefined;
    repaint();
    return true;
  }
  if (target.closest("[data-v2-thread-report-cancel]")) {
    view.reportFor = undefined;
    repaint();
    return true;
  }
  const reason = target.closest<HTMLElement>("[data-v2-thread-report-reason]")?.dataset.v2ThreadReportReason;
  if (reason && REASONS.has(reason) && view.reportFor) {
    const { entryId } = view.reportFor;
    const sent = deps.sendGameMessage({ type: "HOUSE_REPORT", targetPlayerId: dealTarget, reason: reason as HouseReportReason, ...(entryId === undefined ? {} : { entryId }) }, "Finish sign-in before reporting.");
    if (sent) view.reportFor = undefined;
    repaint();
    return true;
  }
  const block = target.closest<HTMLElement>("[data-v2-thread-block]");
  if (block) {
    const blocked = block.dataset.v2ThreadBlock === "on";
    if (deps.sendGameMessage({ type: "HOUSE_BLOCK", targetPlayerId: dealTarget, blocked }, "Finish sign-in before blocking.") && blocked) {
      deps.state.houseThreads.unread.delete(dealTarget);
    }
    return true;
  }
  return false;
};

/** Clicks on Messages / ◁ Deal and the Send button; true when handled. */
export const houseThreadClick = (deps: HudV2Deps, target: Element, dealTarget: string | undefined): boolean => {
  if (!dealTarget) return false;
  if (target.closest("[data-v2-thread-toggle]")) {
    setOpen(deps, dealTarget, !isOpen());
    renderHouseThread(deps, dealTarget);
    // Reopened on a short screen: down to the composer, as a new entry does.
    const body = document.getElementById("v2s-body");
    if (body && isOpen()) body.scrollTop = body.scrollHeight;
    return true;
  }
  if (target.closest("[data-v2-thread-send]")) {
    sendHouseMessage(deps, dealTarget);
    return true;
  }
  return houseSafetyClick(deps, target, dealTarget);
};
