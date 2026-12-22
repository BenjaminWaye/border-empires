// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HudV2Deps } from "../client-hud-v2/client-hud-v2-context.js";
import { dealSkeletonHtml } from "../client-hud-v2/client-hud-v2-diplomacy.js";
import { HOUSE_THREADS_SYNC_EVERY_MS, houseNameFor, houseThreadClick, leaveHouseThread, renderHouseThread, requestHouseThreadOpen, syncHouseThreads } from "./client-house-thread-runtime.js";
import { applyHouseThreadMessage, createInitialHouseThreadState } from "./client-house-thread-state.js";

vi.mock("./client-house-threads.css", () => ({}));

const setup = (unread = 0) => {
  document.body.innerHTML = `<div id="v2s-body">${dealSkeletonHtml("Linnea", "", "p2")}</div>`;
  const state = { me: "p1", playerNames: new Map([["p2", "Linnea"]]), authSessionReady: true, serverSupportedMessageTypes: new Set(["HOUSE_THREADS_SYNC"]), ...createInitialHouseThreadState() };
  if (unread) state.houseThreads.unread.set("p2", unread);
  const sent: unknown[] = [];
  const deps = { state, sendGameMessage: (payload: unknown) => { sent.push(payload); return true; } } as unknown as HudV2Deps;
  return { state, sent, deps };
};

const click = (selector: string, deps: HudV2Deps) => houseThreadClick(deps, document.querySelector(selector)!, "p2");

describe("house thread in a House's deal", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("opens straight on Messages when the House has unread messages, and asks for the thread", () => {
    const { deps, sent } = setup(2);
    renderHouseThread(deps, "p2");
    expect(document.getElementById("v2s-body")?.classList.contains("v2d-thread-open")).toBe(true);
    expect(sent).toEqual([{ type: "HOUSE_THREAD_OPEN", targetPlayerId: "p2" }]);
  });

  it("scrolls to the foot only once the composer is in place, so a first open reaches it", () => {
    const { deps, state } = setup(1);
    renderHouseThread(deps, "p2");
    // The body is 400 tall without the composer and 460 with it.
    const body = document.getElementById("v2s-body")!;
    Object.defineProperty(body, "scrollHeight", { configurable: true, get: () => (document.getElementById("v2h-input") ? 460 : 400) });
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: true, entries: [{ id: 1, fromPlayerId: "p2", at: 1, kind: "message", text: "Hold the ford" }] });
    renderHouseThread(deps, "p2");
    expect(body.scrollTop).toBe(460);
  });

  it("doesn't send a message over the limit, and keeps it in the box", () => {
    const { deps, sent, state } = setup(1);
    renderHouseThread(deps, "p2");
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: true, entries: [] });
    renderHouseThread(deps, "p2");
    const input = document.getElementById("v2h-input") as HTMLTextAreaElement;
    input.value = "x".repeat(281);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(sent).toHaveLength(1);
    expect(input.value).toHaveLength(281);
  });

  it("drops the thread's scrolling when you go back to the list", () => {
    const { deps } = setup(1);
    renderHouseThread(deps, "p2");
    leaveHouseThread();
    expect(document.getElementById("v2s-body")?.classList.contains("v2d-thread-open")).toBe(false);
  });

  it("opens on Messages once when a first-contact card's Write to them asked for it", () => {
    const { deps, sent } = setup();
    requestHouseThreadOpen("p2");
    renderHouseThread(deps, "p2");
    expect(document.getElementById("v2s-body")?.classList.contains("v2d-thread-open")).toBe(true);
    expect(sent).toEqual([{ type: "HOUSE_THREAD_OPEN", targetPlayerId: "p2" }]);
    // Asked while the deal was already drawn: the next repaint opens it.
    click("[data-v2-thread-toggle]", deps);
    requestHouseThreadOpen("p2");
    renderHouseThread(deps, "p2");
    expect(document.getElementById("v2s-body")?.classList.contains("v2d-thread-open")).toBe(true);
    // Taken once: a later repaint after closing it stays closed.
    click("[data-v2-thread-toggle]", deps);
    renderHouseThread(deps, "p2");
    expect(document.getElementById("v2s-body")?.classList.contains("v2d-thread-open")).toBe(false);
  });

  it("stays on the deal otherwise; the Messages tab opens the thread and sends a message", () => {
    const { deps, sent, state } = setup();
    renderHouseThread(deps, "p2");
    expect(sent).toEqual([]);
    expect(click("[data-v2-thread-toggle]", deps)).toBe(true);
    expect(sent).toEqual([{ type: "HOUSE_THREAD_OPEN", targetPlayerId: "p2" }]);
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: true, entries: [] });
    renderHouseThread(deps, "p2");
    const input = document.getElementById("v2h-input") as HTMLTextAreaElement;
    input.value = "Hold the pass";
    click("[data-v2-thread-send]", deps);
    expect(sent.at(-1)).toEqual({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p2", text: "Hold the pass" });
    expect(input.value).toBe("");
    // The gateway refused it: the text comes back into the box with the reason.
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD_REFUSED", otherPlayerId: "p2", message: "You're sending messages too fast. Wait a moment." });
    renderHouseThread(deps, "p2");
    expect((document.getElementById("v2h-input") as HTMLTextAreaElement).value).toBe("Hold the pass");
    expect(document.getElementById("v2h-status")?.textContent).toContain("too fast");
  });

  it("keeps an uncivil message in the box with the reason, without sending it", () => {
    const { deps, sent, state } = setup(1);
    renderHouseThread(deps, "p2");
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: true, entries: [] });
    renderHouseThread(deps, "p2");
    (document.getElementById("v2h-input") as HTMLTextAreaElement).value = "f​uck off";
    click("[data-v2-thread-send]", deps);
    expect(sent).toHaveLength(1);
    expect(document.getElementById("v2h-status")?.textContent).toContain("Keep your message civil.");
  });

  it("shows the one-line reason instead of the input for a guest House", () => {
    const { deps, state } = setup(1);
    renderHouseThread(deps, "p2");
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: false, blockedReason: "This House can't receive messages yet", entries: [] });
    renderHouseThread(deps, "p2");
    expect(document.getElementById("v2h-input")).toBeNull();
    expect(document.getElementById("v2h-composer")?.textContent).toContain("This House can't receive messages yet");
  });

  it("marks a message that arrives while the thread is open as read instead of unread", () => {
    const { deps, sent, state } = setup(1);
    renderHouseThread(deps, "p2");
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: true, entries: [] });
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD_ENTRY", otherPlayerId: "p2", entry: { id: 4, fromPlayerId: "p2", at: 4, kind: "message", text: "Agreed" } });
    expect(state.houseThreads.unread.has("p2")).toBe(false);
    renderHouseThread(deps, "p2");
    expect(sent.at(-1)).toEqual({ type: "HOUSE_THREAD_READ", targetPlayerId: "p2" });
    expect(document.getElementById("v2h-list")?.textContent).toContain("Agreed");
  });
});

describe("departed Houses", () => {
  it("names a House whose account was deleted \"a departed House\"", () => {
    const names = new Map([["p2", "Linnea"], ["deleted-9a", "Deleted empire"]]);
    expect(houseNameFor(names, "deleted-9a")).toBe("a departed House");
    expect(houseNameFor(names, "p2")).toBe("Linnea");
  });

  it("shows the other House's kept messages and offers against a departed House, read-only", () => {
    document.body.innerHTML = `<div id="v2s-body">${dealSkeletonHtml("Deleted empire", "", "deleted-9a")}</div>`;
    const state = { me: "p1", playerNames: new Map<string, string>(), authSessionReady: true, serverSupportedMessageTypes: new Set<string>(), ...createInitialHouseThreadState() };
    state.houseThreads.unread.set("deleted-9a", 1);
    const deps = { state, sendGameMessage: () => true } as unknown as HudV2Deps;
    renderHouseThread(deps, "deleted-9a");
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: "deleted-9a", canMessage: false, blockedReason: "This House has departed.", entries: [{ id: 2, fromPlayerId: "p1", at: 2, kind: "message", text: "A reply" }] });
    renderHouseThread(deps, "deleted-9a");
    expect(document.getElementById("v2h-list")?.textContent).toContain("A reply");
    expect(document.getElementById("v2h-composer")?.textContent).toContain("This House has departed.");
    expect(document.getElementById("v2h-input")).toBeNull();
  });
});

describe("house thread summary sync", () => {
  it("asks on login, then every few minutes, and sooner when Diplomacy opens", () => {
    const { deps, sent, state } = setup();
    syncHouseThreads(state as never, deps.sendGameMessage, 1_000_000);
    syncHouseThreads(state as never, deps.sendGameMessage, 1_010_000);
    expect(sent).toHaveLength(1);
    syncHouseThreads(state as never, deps.sendGameMessage, 1_040_000, true);
    expect(sent).toHaveLength(2);
    syncHouseThreads(state as never, deps.sendGameMessage, 1_040_000 + HOUSE_THREADS_SYNC_EVERY_MS);
    expect(sent).toEqual(Array(3).fill({ type: "HOUSE_THREADS_SYNC" }));
  });

  it("waits for a gateway that supports it", () => {
    const { deps, sent, state } = setup();
    state.serverSupportedMessageTypes.clear();
    syncHouseThreads(state as never, deps.sendGameMessage, 1_000_000);
    expect(sent).toEqual([]);
  });
});
