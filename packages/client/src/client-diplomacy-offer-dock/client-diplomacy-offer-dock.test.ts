import { describe, expect, it } from "vitest";

import { formatOfferCountdown, OFFER_DOCK_MAX_ROWS, offerDockEntries, offerDockHtml, offerDockMessage } from "./client-diplomacy-offer-dock.js";

const truce = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  fromPlayerId: `from-${id}`,
  toPlayerId: "me",
  createdAt: 1_000,
  expiresAt: 301_000,
  durationHours: 12 as const,
  fromName: "Tove",
  ...overrides
});

const state = (truces: ReturnType<typeof truce>[], alliances: Array<{ id: string; fromPlayerId: string; toPlayerId: string; createdAt: number; expiresAt?: number; fromName?: string }> = []) => ({
  me: "me",
  incomingTruceRequests: truces,
  incomingAllianceRequests: alliances
});

describe("diplomacy offer dock", () => {
  // First-15 round 1: an offer's free-text note shows on its card as escaped text; an older preset id reads as its line.
  it("shows the note the sender attached, as text", () => {
    const [entry] = offerDockEntries(state([truce("t1", { note: "Peace <img src=x onerror=alert(1)> & quiet?" })]), new Map(), new Set(), 2_000, () => 60_000);
    expect(entry?.message).toBe("Peace img src=x onerror=alert(1) & quiet?");
    expect(offerDockHtml(entry ? [entry] : [])).toContain('<div class="offer-dock-message">“Peace img src=x onerror=alert(1) &amp; quiet?”</div>');
    const [preset] = offerDockEntries(state([truce("t2", { note: "grow-in-peace" })]), new Map(), new Set(), 2_000, () => 60_000);
    expect(preset?.message).toBe("Truce while we both grow?");
    const [none] = offerDockEntries(state([truce("t3")]), new Map(), new Set(), 2_000, () => 60_000);
    expect(none?.message).toBeUndefined();
  });

  // Run 7 (PR 8): counting a truce offer from when this client first saw it restarted the countdown on every
  // reload, so the dock disagreed with Diplomacy and the Chronicle. Before a server timestamp it reads the device clock.
  it("without a server clock, reads a truce offer on the device clock, so a reload doesn't restart it", () => {
    const unsynced = (): undefined => undefined;
    const [first] = offerDockEntries(state([truce("t1")]), new Map(), new Set(), 61_000, unsynced);
    expect(first?.remainingMs).toBe(240_000);
    const [afterReload] = offerDockEntries(state([truce("t1")]), new Map(), new Set(), 121_000, unsynced);
    expect(afterReload?.remainingMs).toBe(180_000);
    expect(offerDockEntries(state([truce("t1")]), new Map(), new Set(), 301_000, unsynced)).toEqual([]);
  });

  it("without a server clock, counts an alliance offer's lifetime from when this client first saw it", () => {
    const seen = new Map<string, number>();
    const unsynced = (): undefined => undefined;
    const alliance = { id: "a1", fromPlayerId: "p9", toPlayerId: "me", createdAt: 1_000, expiresAt: 301_000 };
    const [first] = offerDockEntries(state([], [alliance]), seen, new Set(), 9_000_000, unsynced);
    expect(first?.remainingMs).toBe(300_000);
    const [later] = offerDockEntries(state([], [alliance]), seen, new Set(), 9_060_000, unsynced);
    expect(later?.remainingMs).toBe(240_000);
  });

  // Regression: an offer first seen after a reload showed its full 5:00 again
  // and then vanished mid-countdown when the server dropped it.
  it("with a server clock, shows the time actually left on an offer first seen late", () => {
    const thirtySecondsLeft = (): number => 30_000;
    const [entry] = offerDockEntries(state([truce("t1")]), new Map(), new Set(), 9_000_000, thirtySecondsLeft);
    expect(entry?.remainingMs).toBe(30_000);
  });

  it("flags an offer that would spend your coin", () => {
    const entries = offerDockEntries(
      state([truce("pay", { terms: { give: { gold: 0 }, ask: { gold: 20 } } }), truce("paid", { terms: { give: { gold: 50 }, ask: { gold: 0 } } })]),
      new Map(),
      new Set(),
      0,
      () => undefined
    );
    expect(Object.fromEntries(entries.map((entry) => [entry.id, entry.costsYou]))).toEqual({ pay: true, paid: false });
    // A resource supply ask commits your slots until cancelled, so it costs you too.
    const [supply] = offerDockEntries(state([truce("supply", { terms: { give: { gold: 0 }, ask: { gold: 0, resources: { CRYSTAL: 2 } } } })]), new Map(), new Set(), 0, () => undefined);
    expect(supply?.costsYou).toBe(true);
  });

  it("forgets offers that are gone, so its first-seen map stays bounded", () => {
    const seen = new Map<string, number>();
    const alliance = (id: string) => ({ id, fromPlayerId: "p9", toPlayerId: "me", createdAt: 0, expiresAt: 300_000 });
    offerDockEntries(state([], [alliance("t1"), alliance("t2")]), seen, new Set(), 0);
    offerDockEntries(state([], [alliance("t2")]), seen, new Set(), 1);
    expect([...seen.keys()]).toEqual(["t2"]);
  });

  it("shows truce terms and an alliance without an expiry", () => {
    const entries = offerDockEntries(
      state([truce("t1", { terms: { give: { gold: 0 }, ask: { gold: 60 } } })], [{ id: "a1", fromPlayerId: "p9", toPlayerId: "me", createdAt: 0, fromName: "Milo" }]),
      new Map(),
      new Set(["a1"]),
      1_000,
      () => undefined
    );
    expect(entries.map((entry) => [entry.kind, entry.headline, entry.terms, entry.remainingMs, entry.pending])).toEqual([
      ["truce", "offers a truce", "you pay 60 coin", 300_000, false],
      ["alliance", "offers an oath of fealty", "", undefined, true]
    ]);
    const html = offerDockHtml(entries);
    // Playtest 2026-11-26: "a 12h truce" ended 2h after accepting; the countdown is the truce's time left.
    expect(html).toContain("<strong>Tove</strong> offers a truce");
    expect(html).not.toContain("12h");
    expect(html).toContain('title="Truce time left"');
    // A new truce's countdown reads as Diplomacy and the Chronicle read it.
    expect(html).toContain(">5m<");
    expect(html).toMatch(/data-offer-id="a1" disabled/);
  });

  it("escapes player-chosen names", () => {
    const html = offerDockHtml(offerDockEntries(state([truce("t1", { fromName: "<img src=x>" })]), new Map(), new Set(), 0));
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x&gt;");
  });

  it("caps the rows and points to Diplomacy for the rest", () => {
    const entries = offerDockEntries(state(["a", "b", "c", "d", "e"].map((id) => truce(id))), new Map(), new Set(), 0, () => undefined);
    const html = offerDockHtml(entries);
    expect(html.match(/class="offer-dock-row"/g)).toHaveLength(OFFER_DOCK_MAX_ROWS);
    expect(html).toContain("+2 more offers in Diplomacy");
  });

  it("maps buttons to the same messages the Alliances tab sends", () => {
    expect(offerDockMessage("accept", "truce", "t1")).toEqual({ type: "TRUCE_ACCEPT", requestId: "t1", confirmedResourceSupply: true });
    expect(offerDockMessage("decline", "truce", "t1")).toEqual({ type: "TRUCE_REJECT", requestId: "t1" });
    expect(offerDockMessage("accept", "alliance", "a1")).toEqual({ type: "ALLIANCE_ACCEPT", requestId: "a1", confirmedResourceSupply: true });
    expect(offerDockMessage("decline", "alliance", "a1")).toEqual({ type: "ALLIANCE_REJECT", requestId: "a1" });
    expect(offerDockMessage("cancel", "truce", "t1")).toBeUndefined();
    expect(offerDockMessage("accept", "truce", undefined)).toBeUndefined();
  });

  it("formats the countdown as minutes and seconds", () => {
    expect(formatOfferCountdown(300_000)).toBe("5:00");
    expect(formatOfferCountdown(61_001)).toBe("1:02");
    expect(formatOfferCountdown(1)).toBe("0:01");
    // Offers now wait up to a week for an offline player.
    expect(formatOfferCountdown(7 * 86_400_000)).toBe("7d 0h");
    expect(formatOfferCountdown(3_600_000 + 5 * 60_000)).toBe("1h 05m");
  });
});
