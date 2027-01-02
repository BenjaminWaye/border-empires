import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Round 22 (pt-oldphone): "the Battle and Victory banners covered the battle".
it("sits right under the tracker's line on a phone, lower only while the raid bar is there", () => {
  const css = readFileSync(new URL("./client-battle-banner.css", import.meta.url), "utf8");
  expect(css).toContain("body.hud-v2-compact #battle-banner { top: calc(var(--v2c-top) + 42px); }");
  expect(css).toContain('body.hud-v2-compact:has(#battle-warning-banner[style*="block"]) #battle-banner { top: calc(var(--v2c-top) + 104px); }');
});
