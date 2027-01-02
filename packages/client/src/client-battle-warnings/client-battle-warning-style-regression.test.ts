import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Round 22 (pt-grandparent): on a phone the bar covered the Army button and the guide card's first line.
it("sits under the tracker's line on a phone, and the guide under it", () => {
  const css = readFileSync(new URL("./client-battle-warning-style.css", import.meta.url), "utf8");
  expect(css).toContain("body.hud-v2-compact #battle-warning-banner { top: calc(var(--v2c-top) + 40px); }");
  expect(css).toMatch(/:has\(#battle-warning-banner\[style\*="block"\]\) #tutorial-guide-root:not\(\.tg-raised\) \{ top: calc\(var\(--v2c-top\) \+ 100px\)/);
});
