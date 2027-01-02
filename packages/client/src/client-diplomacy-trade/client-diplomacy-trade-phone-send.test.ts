import { describe, expect, it } from "vitest";
import { diplomacyTradeStyles } from "./client-diplomacy-trade-style.js";

// Six-player playtest 2027-01-01 (pt-oldphone): a truce is picked near the top of the deal and sent at the very bottom,
// under a list of goods nobody has. Layout isn't computed in tests, so this holds the rules that keep Send in view.
describe("a deal on a phone", () => {
  const phone = diplomacyTradeStyles.slice(diplomacyTradeStyles.indexOf("@container (max-width: 440px)"));
  it("keeps Send in view over the whole list", () => {
    expect(phone).toMatch(/\.diplomacy-trade-deal \{ display: contents; \}/);
    expect(phone).toMatch(/\.diplomacy-trade-actions \{\s*position: sticky; bottom: 0;/);
  });
});
