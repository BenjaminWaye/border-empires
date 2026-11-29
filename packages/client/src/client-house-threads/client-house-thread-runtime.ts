import { DEPARTED_HOUSE_NAME, houseMessageRefusal, isDepartedHouseId } from "@border-empires/shared";
import "./client-house-threads.css";

import { forgetWritten, writeHtml, type HudV2Deps } from "../client-hud-v2/client-hud-v2-context.js";
import {
  HOUSE_THREAD_SKELETON,
  houseThreadComposerHtml,
  houseThreadListHtml,
  houseThreadStatusHtml,
  houseThreadTabHtml
} from "./client-house-thread-html.js";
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
    forgetWritten("v2h-list", "v2h-status", "v2h-composer", "v2d-thread-tab");
    setOpen(deps, target, takeMessagesRequest(target) || (threads.unread.get(target) ?? 0) > 0);
  } else if (takeMessagesRequest(target) && !isOpen()) setOpen(deps, target, true);
  const open = isOpen();
  writeHtml("v2d-thread-tab", houseThreadTabHtml(open, threads.unread.get(target) ?? 0));
  if (!open) return;
  const view = threads.threads.get(target);
  const list = document.getElementById("v2h-list");
  const lastId = String(view?.entries.at(-1)?.id ?? "");
  writeHtml("v2h-list", houseThreadListHtml(view, { me: state.me, otherName: houseNameFor(state.playerNames, target) || "this House", nameOf: (id) => houseNameFor(state.playerNames, id), nowMs: Date.now() }));
  // A new entry scrolls the thread to its end.
  if (list && list.dataset.lastId !== lastId) {
    list.dataset.lastId = lastId;
    list.scrollTop = list.scrollHeight;
  }
  writeHtml("v2h-composer", houseThreadComposerHtml(view));
  writeHtml("v2h-status", houseThreadStatusHtml(view));
  const input = document.getElementById("v2h-input") as HTMLTextAreaElement | null;
  if (input && view?.refusedText && !input.value) {
    input.value = view.refusedText;
    view.refusedText = undefined;
  }
  if (input && !input.dataset.bound) {
    input.dataset.bound = "1";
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
  if (!text.trim()) return;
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
  writeHtml("v2h-status", "");
};

/** Clicks on the Messages tab and the Send button; true when handled. */
export const houseThreadClick = (deps: HudV2Deps, target: Element, dealTarget: string | undefined): boolean => {
  if (!dealTarget) return false;
  if (target.closest("[data-v2-thread-toggle]")) {
    setOpen(deps, dealTarget, !isOpen());
    renderHouseThread(deps, dealTarget);
    return true;
  }
  if (target.closest("[data-v2-thread-send]")) {
    sendHouseMessage(deps, dealTarget);
    return true;
  }
  return false;
};
