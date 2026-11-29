import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8");

// UI review 2026-11-28: on laptop widths the result toast (top: 72px) slid under the Ranks/Chronicle bubbles, and the
// AFC offline launcher sat on top of the town screen's build list.
describe("map HUD chrome placement", () => {
  it("drops desktop map toasts below the nav stack, but not over an open screen or the narrow-desktop tracker", () => {
    const css = read("./client-hud-v2.css");
    const block = css.match(/@media \(min-width: (\d+)px\) \{\s*body\.hud-v2:not\(\.hud-v2-compact\):not\(\.hud-v2-screen-open\) #capture-overlay \{ top: (\d+)px; \}/);
    expect(block).not.toBeNull();
    expect(Number(block?.[1])).toBeGreaterThanOrEqual(1060);
    expect(Number(block?.[2])).toBeGreaterThanOrEqual(134);
  });

  it("hides the AFC offline launcher while a full screen is open, out-ranking the hud-v2 display rule", () => {
    const css = read("../client-afc-recovery/client-afc-recovery.css");
    expect(css).toContain("body.hud-v2.hud-v2-screen-open .afc-recovery-status-minimized { display: none; }");
  });
});
