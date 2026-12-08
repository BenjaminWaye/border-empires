import { describe, expect, it } from "vitest";

import { dealFactsHtml, dealFactsText } from "./client-hud-v2-diplomacy.js";

// Playtest 2026-11-12 (pt-predator, pt-diplomat): the deal header read
// "20 tiles · you 1" and nobody could tell what the 1 was.
describe("dealFactsText", () => {
  it("says the second count is your own tiles", () => {
    expect(dealFactsText("Truce", 20, 1)).toBe("Truce · 20 garrisoned tiles · you have 1");
  });

  it("drops what it doesn't know and singularises one tile", () => {
    expect(dealFactsText("", 1, undefined)).toBe("1 garrisoned tile");
    expect(dealFactsText("", undefined, undefined)).toBe("");
  });

  // Regression (UI review 2026-12-07): "984 garrisoned tiles · you have 329" in one weight; which number is whose
  // didn't read at a glance.
  it("bolds both tile counts and nothing else", () => {
    expect(dealFactsHtml("Truce · 2 hours · 1,204 garrisoned tiles · you have 980")).toBe("Truce · 2 hours · <b>1,204</b> garrisoned tiles · you have <b>980</b>");
    expect(dealFactsHtml("<i>1</i> garrisoned tile")).toBe("&lt;i&gt;1&lt;/i&gt; garrisoned tile");
  });
});
