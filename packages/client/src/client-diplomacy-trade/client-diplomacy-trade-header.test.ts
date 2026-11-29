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
});
