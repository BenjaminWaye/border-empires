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
    expect(houseThreadTabHtml(true, 0)).toContain("Deal");
  });

  it("labels times as the clock today and with the weekday before", () => {
    expect(houseThreadTimeLabel(new Date(2026, 10, 29, 9, 5).getTime(), input.nowMs)).toBe("09:05");
    expect(houseThreadTimeLabel(new Date(2026, 10, 27, 23, 59).getTime(), input.nowMs)).toBe("Fri 23:59");
  });
});
