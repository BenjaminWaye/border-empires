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

  // Regression (UI review 2026-12-07): "◁ Deal" in the gold primary fill read as a back button and the main action.
  it("switches Deal | Messages with the showing view lit, no back arrow and no primary fill", () => {
    for (const open of [false, true]) {
      const html = houseThreadTabHtml(open, 0);
      expect(html).not.toContain("◁");
      expect(html).not.toContain("v2s-btn-primary");
      expect(html).toContain(`data-v2-thread-show="deal" aria-pressed="${!open}"`);
      expect(html).toContain(`data-v2-thread-show="messages" aria-pressed="${open}"`);
    }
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
  });

  // Regression (UI review 2026-12-07): "◁ All empires" was its 13px text with no padding, ~18pt tall on phones.
  it("gives the deal's back link a full touch target on phones", () => {
    const css = readFileSync(new URL("../client-hud-v2/client-hud-v2-compact-screens.css", import.meta.url), "utf8");
    expect(css).toMatch(/body\.hud-v2-compact \.v2d-deal-nav \[data-v2-dip-back\] \{[^}]*min-height: var\(--v2c-touch\)/);
  });

  it("labels times as the clock today and with the weekday before", () => {
    expect(houseThreadTimeLabel(new Date(2026, 10, 29, 9, 5).getTime(), input.nowMs)).toBe("09:05");
    expect(houseThreadTimeLabel(new Date(2026, 10, 27, 23, 59).getTime(), input.nowMs)).toBe("Fri 23:59");
  });
});
