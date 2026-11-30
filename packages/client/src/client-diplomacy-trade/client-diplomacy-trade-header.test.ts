// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { DiplomacyStanceReply } from "./client-diplomacy-trade-view.js";
import { renderTradeHeader } from "./client-diplomacy-trade-header.js";

describe("the trade screen's stance line", () => {
  // Regression (first-15 r4, pt-diplomat): a human House read "Another player.", which told the player which
  // Houses are AI. The owner decided the game never says so.
  it("does not mark a human House as another player", () => {
    const overlay = document.createElement("div");
    overlay.innerHTML = '<p data-trade-stance></p><p data-trade-temperament></p><ul data-trade-modifiers></ul><div data-trade-war></div>';
    renderTradeHeader(overlay, { found: true, ai: false } as DiplomacyStanceReply, "House Vell", undefined);
    expect(overlay.querySelector("[data-trade-stance]")?.textContent).toBe("");
    expect(overlay.textContent).not.toContain("Another player");
  });

  // Regression (first-15 r4, pt-strategist): "Cautious. … looking for peace: their armies are spent" beside
  // "Warlike · Dearer truces, slow to seek peace" read as a contradiction. Each is labelled as what it is.
  it("labels the mood as today's state and the temperament as the House's nature", () => {
    const overlay = document.createElement("div");
    overlay.innerHTML = '<p data-trade-stance></p><p data-trade-temperament></p><ul data-trade-modifiers></ul><div data-trade-war></div>';
    const reply = {
      found: true, ai: true,
      attitude: { level: "CAUTIOUS", modifiers: [] },
      stance: { kind: "SEEKING_PEACE", reason: "House Umberly is looking for peace: their armies are spent." },
      temperament: { label: "Warlike", traits: "Dearer truces, slow to seek peace" }
    } as unknown as DiplomacyStanceReply;
    renderTradeHeader(overlay, reply, "House Umberly", undefined);
    expect(overlay.querySelector("[data-trade-stance]")?.textContent).toMatch(/^Right now: .*armies are spent\.$/);
    expect(overlay.querySelector("[data-trade-temperament]")?.textContent).toBe("By nature: Warlike · Dearer truces, slow to seek peace");
  });
});
