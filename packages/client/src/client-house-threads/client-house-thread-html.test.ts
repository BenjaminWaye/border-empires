import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  houseCardMarksHtml,
  houseThreadComposerHtml,
  houseThreadListHtml,
  houseThreadTabHtml,
  houseThreadTimeLabel
} from "./client-house-thread-html.js";

const input = { me: "p1", otherName: "Linnea", nameOf: (id: string) => (id === "p2" ? "Linnea" : ""), nowMs: new Date(2026, 10, 29, 18, 0).getTime() };

describe("house thread: no reply yet", () => {
  const H = 3_600_000;
  const msg = (id: number, from: string, hoursAgo: number) => ({ id, fromPlayerId: from, at: input.nowMs - hoursAgo * H, kind: "message" as const, text: "hi" });
  // Playtest day 6: eleven letters to a liege over six days and the thread said nothing.
  it("says how long your unanswered letters have waited", () => {
    expect(houseThreadListHtml({ canMessage: true, entries: [msg(1, "p2", 30), msg(2, "p1", 16)] }, input)).toContain("No reply yet · sent 16h ago");
    expect(houseThreadListHtml({ canMessage: true, entries: [msg(1, "p1", 80), msg(2, "p1", 60), msg(3, "p1", 50)] }, input)).toContain("No reply to your last 3 letters · 2d");
  });
  it("says nothing once they answered, or within the first hour", () => {
    expect(houseThreadListHtml({ canMessage: true, entries: [msg(1, "p1", 16), msg(2, "p2", 2)] }, input)).not.toContain("data-v2-thread-awaiting");
    expect(houseThreadListHtml({ canMessage: true, entries: [msg(1, "p1", 0.5)] }, input)).not.toContain("data-v2-thread-awaiting");
  });
  // Review: blocking hides their replies, and a truce offer after the letter moved the clock.
  it("says nothing after you block them, and times the wait from your newest letter", () => {
    expect(houseThreadListHtml({ canMessage: false, blockedByMe: true, entries: [msg(1, "p1", 16)] }, input)).not.toContain("data-v2-thread-awaiting");
    const offer = { id: 2, fromPlayerId: "p1", at: input.nowMs - 0.2 * H, kind: "offer" as const, offer: "truce" as const };
    expect(houseThreadListHtml({ canMessage: true, entries: [msg(1, "p1", 20), offer] }, input)).toContain("No reply yet · sent 20h ago");
  });
});

describe("house thread markup", () => {
  // Regression (first-15 r4, pt-diplomat): the thread said "You offered a truce" and never that it was accepted.
  it("shows the answer to an offer", () => {
    const html = houseThreadListHtml({
      canMessage: true,
      entries: [
        { id: 1, fromPlayerId: "p1", at: input.nowMs, kind: "offer", offer: "truce" },
        { id: 2, fromPlayerId: "p2", at: input.nowMs, kind: "accepted", offer: "truce" },
        { id: 3, fromPlayerId: "p2", at: input.nowMs, kind: "declined", offer: "alliance" }
      ]
    }, input);
    expect(html).toContain("<b>Linnea</b> accepted the truce");
    expect(html).toContain("<b>Linnea</b> declined the oath of fealty");
  });

  it("escapes message text and shows offers inline with their notes", () => {
    const html = houseThreadListHtml({
      canMessage: true,
      entries: [
        { id: 1, fromPlayerId: "p2", at: input.nowMs, kind: "message", text: "<img src=x onerror=alert(1)>" },
        { id: 2, fromPlayerId: "p1", at: input.nowMs, kind: "offer", offer: "alliance", text: "Together & strong" },
        { id: 3, fromPlayerId: "p2", at: input.nowMs, kind: "offer", offer: "trade" }
      ]
    }, input);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("<b>You</b> offered an oath of fealty");
    expect(html).toContain("Together &amp; strong");
    expect(html).toContain("<b>Linnea</b> offered a resource trade");
    expect(html).toContain("v2h-theirs");
  });

  it("says when a thread is empty or still loading", () => {
    expect(houseThreadListHtml({ canMessage: true, entries: [] }, input)).toContain("No messages with Linnea yet.");
    expect(houseThreadListHtml(undefined, input)).toContain("Loading");
  });

  it("hides the input with a one-line reason for a guest House", () => {
    expect(houseThreadComposerHtml({ canMessage: false, blockedReason: "This House can't receive messages yet", entries: [] })).toMatch(/^<p class="v2h-blocked">This House can't receive messages yet<\/p><p class="v2h-conduct">/);
    const composer = houseThreadComposerHtml({ canMessage: true, entries: [] });
    expect(composer).toContain(`maxlength="280"`);
    expect(composer).toContain("data-v2-thread-send");
  });

  it("marks House cards with a coarse activity dot and unread count", () => {
    expect(houseCardMarksHtml(undefined, 0)).toBe("");
    expect(houseCardMarksHtml("today", 0)).toContain(`aria-label="Active today"`);
    expect(houseCardMarksHtml("week", 3)).toContain(`aria-label="Active this week"`);
    expect(houseCardMarksHtml(undefined, 3)).toContain(">3<");
    expect(houseThreadTabHtml(false, 2)).toContain("Messages · 2");
  });

  // Regression (UI review 2026-12-07): "◁ Deal" in the gold primary fill read as the screen's main action. It stays a
  // back step up to the deal (Messages opens from it), drawn as a link like "◁ All empires".
  it("goes back to the deal with a plain back link, and offers Messages from the deal", () => {
    const back = houseThreadTabHtml(true, 0);
    expect(back).toContain("◁ Deal");
    expect(back).toContain(`class="v2s-link v2h-back"`);
    expect(back).not.toContain("v2s-btn");
    // A way back, not a toggle: no aria-pressed for a screen reader to call "selected".
    expect(back).not.toContain("aria-pressed");
    expect(houseThreadTabHtml(false, 2)).toMatch(/class="v2s-btn v2s-btn-sm v2h-tab"[^>]*>Messages · 2</);
  });

  // Regression (UI review 2026-12-07): a blocked House read "No messages yet" on top and "You blocked this House."
  // ~600pt below, under an empty thread; the state now leads the safety row beside Unblock.
  it("doesn't invite a message to a House you blocked, or repeat the block under the thread", () => {
    const blocked = { canMessage: false, blockedReason: "You blocked this House.", blockedByMe: true, entries: [] };
    expect(houseThreadListHtml(blocked, input)).toBe("");
    expect(houseThreadComposerHtml(blocked, true)).not.toContain("You blocked this House.");
    expect(houseThreadComposerHtml(blocked, true)).toContain("v2h-conduct");
    // No safety row (a gateway without it): the reason stays under the thread.
    expect(houseThreadComposerHtml(blocked, false)).toContain("You blocked this House.");
    // Review of #3238: a guest who also blocked gets the guest reason, which "Blocked" above doesn't explain.
    const guest = { ...blocked, blockedReason: "Save your empire to a real account to send messages." };
    expect(houseThreadComposerHtml(guest, true)).toContain("Save your empire to a real account to send messages.");
  });

  // Regression (UI review 2026-12-07): "◁ All empires" was its 13px text with no padding, ~18pt tall on phones; the
  // thread's buttons were 36pt and each message's ⚑ 28pt; Profile ▸ wrapped onto a line of its own; a blocked thread
  // with nothing in it stood a screen tall and empty.
  it("sizes the deal header and thread for phones", () => {
    const compact = readFileSync(new URL("../client-hud-v2/client-hud-v2-compact-screens.css", import.meta.url), "utf8");
    expect(compact).toMatch(/body\.hud-v2-compact \.v2d-deal-nav \[data-v2-dip-back\] \{[^}]*min-height: var\(--v2c-touch\)/);
    expect(compact).toMatch(/body\.hud-v2-compact \.v2d-deal-profile-link \{ display: none; \}/);
    const thread = readFileSync(new URL("./client-house-threads.css", import.meta.url), "utf8");
    expect(thread).toMatch(/body\.hud-v2-compact \.v2h-back \{[^}]*min-height: var\(--v2c-touch\)/);
    expect(thread).toMatch(/body\.hud-v2-compact \.v2h-thread \.v2s-btn-sm, body\.hud-v2-compact \.v2h-tab \{ height: var\(--v2c-touch\); \}/);
    expect(thread).toMatch(/body\.hud-v2-compact \.v2h-flag \{ min-width: var\(--v2c-touch\); min-height: var\(--v2c-touch\);/);
    expect(thread).toContain(".v2d-thread-open .v2h-thread.v2h-thread-empty { flex: 0 0 auto; }");
    // Review of #3238: :has() needs Safari 15.4; the iOS app supports 15.0.
    expect(thread.replace(/\/\*[\s\S]*?\*\//g, "")).not.toContain(":has(");
    expect(compact).toContain("body.hud-v2-compact #v2d-thread-tab:empty { display: none; }");
  });

  it("labels times as the clock today and with the weekday before", () => {
    expect(houseThreadTimeLabel(new Date(2026, 10, 29, 9, 5).getTime(), input.nowMs)).toBe("09:05");
    expect(houseThreadTimeLabel(new Date(2026, 10, 27, 23, 59).getTime(), input.nowMs)).toBe("Fri 23:59");
  });
});
