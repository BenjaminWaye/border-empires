// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HOUSE_MESSAGE_CONDUCT_NOTE } from "@border-empires/shared";
import type { HudV2Deps } from "../client-hud-v2/client-hud-v2-context.js";
import { dealSkeletonHtml } from "../client-hud-v2/client-hud-v2-diplomacy.js";
import { houseThreadClick, renderHouseThread } from "./client-house-thread-runtime.js";
import { applyHouseThreadMessage, createInitialHouseThreadState } from "./client-house-thread-state.js";

vi.mock("./client-house-threads.css", () => ({}));

// Report and Block in a House thread (client-house-thread-safety-html.ts), for store review's UGC rules.

const setup = (target = "p2", supported = ["HOUSE_THREADS_SYNC", "HOUSE_BLOCK", "HOUSE_REPORT"]) => {
  document.body.innerHTML = `<div id="v2s-body">${dealSkeletonHtml("Linnea", "", target)}</div>`;
  const state = { me: "p1", playerNames: new Map([["p2", "Linnea"]]), authSessionReady: true, serverSupportedMessageTypes: new Set(supported), ...createInitialHouseThreadState() };
  state.houseThreads.unread.set(target, 1);
  const sent: Array<Record<string, unknown>> = [];
  const deps = { state, sendGameMessage: (payload: Record<string, unknown>) => { sent.push(payload); return true; } } as unknown as HudV2Deps;
  renderHouseThread(deps, target);
  applyHouseThreadMessage(state, {
    type: "HOUSE_THREAD", otherPlayerId: target, canMessage: true,
    entries: [{ id: 3, fromPlayerId: target, at: 3, kind: "message", text: "you are awful" }, { id: 4, fromPlayerId: "p1", at: 4, kind: "message", text: "mine" }]
  });
  renderHouseThread(deps, target);
  const click = (selector: string) => houseThreadClick(deps, document.querySelector(selector)!, target);
  return { state, sent, deps, click };
};

describe("house thread safety controls", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("flags only the other House's messages and shows the conduct line with the Terms link", () => {
    setup();
    const flags = Array.from(document.querySelectorAll<HTMLElement>("[data-v2-thread-report-entry]"));
    expect(flags.map((flag) => flag.dataset.v2ThreadReportEntry)).toEqual(["3"]);
    const composer = document.getElementById("v2h-composer")!;
    expect(composer.textContent).toContain(HOUSE_MESSAGE_CONDUCT_NOTE);
    expect(composer.querySelector("a")?.getAttribute("href")).toBe("/terms.html");
    expect(document.querySelector("[data-v2-thread-block]")?.textContent).toBe("Block");
  });

  it("reports a message with the picked reason, and shows the gateway's answer", () => {
    const { sent, click, state, deps } = setup();
    expect(click("[data-v2-thread-report-entry='3']")).toBe(true);
    expect(document.getElementById("v2h-safety")?.textContent).toContain("Report message:");
    click("[data-v2-thread-report-reason='abuse']");
    expect(sent.at(-1)).toEqual({ type: "HOUSE_REPORT", targetPlayerId: "p2", reason: "abuse", entryId: 3 });
    applyHouseThreadMessage(state, { type: "HOUSE_REPORT_RESULT", otherPlayerId: "p2", ok: true, message: "Report sent. We'll review it." });
    renderHouseThread(deps, "p2");
    expect(document.getElementById("v2h-status")?.textContent).toBe("Report sent. We'll review it.");
    expect(document.querySelector("[data-v2-thread-report-reason]")).toBeNull();
  });

  it("reports the whole House, and can cancel the picker", () => {
    const { sent, click } = setup();
    click("[data-v2-thread-report]");
    click("[data-v2-thread-report-cancel]");
    expect(document.querySelector("[data-v2-thread-report-reason]")).toBeNull();
    click("[data-v2-thread-report]");
    expect(document.getElementById("v2h-safety")?.textContent).toContain("Report House:");
    click("[data-v2-thread-report-reason='spam']");
    expect(sent.at(-1)).toEqual({ type: "HOUSE_REPORT", targetPlayerId: "p2", reason: "spam" });
  });

  it("blocks, then offers Unblock once the gateway sends the blocked thread", () => {
    const { sent, click, state, deps } = setup();
    state.houseThreads.unread.set("p2", 2);
    click("[data-v2-thread-block]");
    expect(sent.at(-1)).toEqual({ type: "HOUSE_BLOCK", targetPlayerId: "p2", blocked: true });
    expect(state.houseThreads.unread.has("p2")).toBe(false);
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: false, blockedReason: "You blocked this House.", blockedByMe: true, entries: [] });
    renderHouseThread(deps, "p2");
    expect(document.querySelector("[data-v2-thread-block]")?.textContent).toBe("Unblock");
    expect(document.getElementById("v2h-safety")?.textContent).toContain("Blocked");
    expect(document.getElementById("v2h-composer")?.textContent).not.toContain("You blocked this House.");
    // Nothing said and blocked: the panel shrinks to fit (a class, not :has(), for iOS 15.0).
    expect(document.getElementById("v2h-thread")?.classList.contains("v2h-thread-empty")).toBe(true);
    // Regression (UI review 2026-12-07): the picker replaced the row and nothing said the House was blocked.
    click("[data-v2-thread-report]");
    expect(document.getElementById("v2h-safety")?.textContent).toContain("Blocked");
    expect(document.getElementById("v2h-safety")?.textContent).toContain("Report House:");
    click("[data-v2-thread-report-cancel]");
    click("[data-v2-thread-block]");
    expect(sent.at(-1)).toEqual({ type: "HOUSE_BLOCK", targetPlayerId: "p2", blocked: false });
  });

  it("hides Report and Block for a departed House and on a gateway without them", () => {
    setup("deleted-9a");
    expect(document.getElementById("v2h-safety")?.innerHTML).toBe("");
    expect(document.querySelector("[data-v2-thread-report-entry]")).toBeNull();
    setup("p2", ["HOUSE_THREADS_SYNC"]);
    expect(document.querySelector("[data-v2-thread-block]")).toBeNull();
  });
});
