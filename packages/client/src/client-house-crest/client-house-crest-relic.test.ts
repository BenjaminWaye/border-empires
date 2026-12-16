// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import { crestSvg } from "./client-house-crest-art.js";
import { relicStyleRule } from "./client-house-crest-relic.js";

describe("gilded crest relics", () => {
  it("swaps a crest's flat gold for its relic, both lightings of every part, in one rule", () => {
    const rule = relicStyleRule("crest-orrery", ["blob:a", "blob:b"]);
    expect(rule).toContain('.is-gilded[data-crest="crest-orrery"]>.crest-gilt{visibility:hidden}');
    expect(rule).toContain('.crest-relic[data-relic="crest-orrery-0"],.crest-relic[data-relic="crest-orrery-0"]::after{background-image:url("blob:a")}');
    expect(rule).toContain('.crest-relic[data-relic="crest-orrery-1"],.crest-relic[data-relic="crest-orrery-1"]::after{background-image:url("blob:b")}');
  });

  it("keeps the flat gold showing where no relic can be cast", () => {
    const markup = crestSvg("crest-phoenix");
    expect(markup).toContain('class="crest-gilt"');
    expect(document.getElementById("crest-relic-style")?.textContent ?? "").not.toContain("crest-phoenix");
  });
});
