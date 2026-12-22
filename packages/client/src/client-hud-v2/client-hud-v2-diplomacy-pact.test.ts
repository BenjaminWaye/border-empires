// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

import type { BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import type { ActiveTruceView } from "../client-types.js";
import { dealPactClick, dealPactHtml, type DealPactInput } from "./client-hud-v2-diplomacy-pact.js";

const HOUR = 3_600_000;
const truce = (overrides: Partial<ActiveTruceView> = {}): ActiveTruceView => ({
  otherPlayerId: "ai-4",
  otherPlayerName: "Bryn",
  startedAt: 0,
  endsAt: 14 * HOUR,
  createdByPlayerId: "me",
  ...overrides
});
const input = (overrides: Partial<DealPactInput> = {}): DealPactInput => ({
  targetId: "ai-4",
  allies: [],
  activeTruces: [],
  activeAllianceBreaks: [],
  nowMs: 0,
  ...overrides
});

const element = (html: string, selector: string): HTMLElement => {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host.querySelector<HTMLElement>(selector)!;
};

// Playtest 2026-11-13 (pt-strategist): Break Truce was only in the Alliances
// panel and the tile menu on the partner's land, so on a phone it couldn't be reached.
describe("Diplomacy deal pact line", () => {
  it("offers Break Truce for a negotiated truce", () => {
    const html = dealPactHtml(input({ activeTruces: [truce()] }));
    expect(html).toContain("Truce · 14h left");
    expect(html).toContain('data-v2-dip-break="truce" data-player-id="ai-4"');
    expect(html).not.toContain("data-v2-dip-alliances");
  });

  // Playtest run 2: a truce ran out with no warning.
  it("warns in the last two hours with the minutes left", () => {
    const html = dealPactHtml(input({ activeTruces: [truce({ endsAt: HOUR + 40 * 60_000 })] }));
    expect(html).toContain("Truce ends in 1h 40m");
    expect(html).toContain("v2d-pact-ending");
    expect(dealPactHtml(input({ activeTruces: [truce()] }))).not.toContain("v2d-pact-ending");
  });

  // Run 7 (PR 8): the 48h cap was found only when Extend greyed out, and nothing said what followed.
  it("shows the 48h cap, the hours that can still be added and what follows", () => {
    const cap = (endsAt: number): string => element(dealPactHtml(input({ activeTruces: [truce({ endsAt })] })), "[data-v2-truce-cap]").textContent ?? "";
    // A fresh 12h truce can take 24h and then 12h: the line gives the total, not the largest single extension.
    expect(cap(12 * HOUR)).toBe("Max 48h · 36h more can be added · A new truce can be offered once this ends");
    expect(cap(14 * HOUR)).toBe("Max 48h · 24h more can be added · A new truce can be offered once this ends");
    expect(cap(30 * HOUR)).toBe("Max 48h · 12h more can be added · A new truce can be offered once this ends");
    expect(cap(40 * HOUR)).toBe("Max 48h · can't be extended · A new truce can be offered once this ends");
    expect(dealPactHtml(input({ allies: ["ai-4"] }))).not.toContain("data-v2-truce-cap");
  });

  it("says a Court armistice is binding instead of offering a break", () => {
    const html = dealPactHtml(input({ activeTruces: [truce({ origin: "court" })] }));
    expect(html).toContain("Court armistice · binding");
    expect(html).not.toContain("data-v2-dip-break");
  });

  it("offers Break Alliance for an ally, or the time left once breaking", () => {
    expect(dealPactHtml(input({ allies: ["ai-4"] }))).toContain('data-v2-dip-break="alliance"');
    const breaking = dealPactHtml(input({ allies: ["ai-4"], activeAllianceBreaks: [{ otherPlayerId: "ai-4", otherPlayerName: "Bryn", startedAt: 0, endsAt: 20 * HOUR, createdByPlayerId: "me" }] }));
    expect(breaking).toContain("Oath ends in 20h");
    expect(breaking).not.toContain("data-v2-dip-break");
  });

  it("is empty with no pact", () => {
    expect(dealPactHtml(input())).toBe("");
  });

  it("confirms before sending TRUCE_BREAK", () => {
    const sendGameMessage = vi.fn().mockReturnValue(true);
    const sheets: BreakPactSheetOptions[] = [];
    const state = { playerNames: new Map([["ai-4", "Bryn"]]) } as never;
    const button = element(dealPactHtml(input({ activeTruces: [truce()] })), "[data-v2-dip-break]");
    expect(dealPactClick({ state, sendGameMessage }, button, (o) => { sheets.push(o); return true; })).toBe(true);
    expect(sendGameMessage).not.toHaveBeenCalled();
    expect(sheets[0]?.title).toBe("Break truce with Bryn?");
    sheets[0]!.onConfirm();
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "TRUCE_BREAK", targetPlayerId: "ai-4" }, expect.any(String));
  });

  // 2026-11-21: the old Alliances side panel was deleted; the deal screen is the only Diplomacy UI.
  it("has no link out to the removed Alliances panel", () => {
    const allied = dealPactHtml(input({ allies: ["ai-4"] }));
    expect(allied).toContain("Break Oath");
    expect(allied).not.toContain("Alliances ▸");
  });
});
