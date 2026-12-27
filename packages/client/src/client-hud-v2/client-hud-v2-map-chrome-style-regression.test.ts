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

  // UI review 2026-12-03: the victory-hold banner shares the toasts' top: 72px and slid under the nav the same way.
  it("drops the victory-hold banner below the nav only once its 560px card clears the tracker column", () => {
    const css = read("./client-hud-v2.css");
    const block = css.match(/@media \(min-width: (\d+)px\) \{\s*body\.hud-v2:not\(\.hud-v2-compact\):not\(\.hud-v2-screen-open\) #victory-alert-overlay \{ top: (\d+)px; \}/);
    expect(block).not.toBeNull();
    // Centred 560px card: left edge = vw/2 - 280 must clear the tracker's right edge (296px).
    expect(Number(block?.[1]) / 2 - 280).toBeGreaterThan(296);
    expect(Number(block?.[2])).toBeGreaterThanOrEqual(134);
  });

  // UI review 2026-12-03: "Capacity 10,000" ran past the phone orb's rim. Its plate has the pool alone.
  it("keeps only the pool's figure on the phone orb's plate", () => {
    expect(read("./client-hud-v2-orb.css")).toContain("body.hud-v2-compact :is(.hud-v2-orb-cap, .hud-v2-orb-refill, .hud-v2-orb-drain) { display: none; }");
  });

  // Checked in the browser 2026-12-26: `#hud button` won, so the ring's button took every press meant for the middle.
  it("lets presses in the middle of the manpower ring through to the action button", () => {
    const orb = read("./client-hud-v2-orb.css");
    expect(orb).toContain("#hud .hud-v2-orb { pointer-events: none; }");
    expect(orb).toMatch(/\.hud-v2-orb-frame \{[^}]*pointer-events: stroke;/);
    expect(orb).toMatch(/\.hud-v2-orb-plate \{[^}]*pointer-events: auto;/);
  });

  // Playtest 2026-12: a badge clearing moved the next Chronicle tabs under the finger.
  it("keeps the Chronicle tabs' badge out of the row's flow", () => {
    const screens = read("./client-hud-v2-screens.css");
    expect(screens).toMatch(/\.v2c-tab \{[^}]*position: relative;/);
    expect(screens).toMatch(/\.v2c-tab-badge \{[^}]*position: absolute;/);
  });

  it("hides the AFC offline launcher while a full screen is open, out-ranking the hud-v2 display rule", () => {
    const css = read("../client-afc-recovery/client-afc-recovery.css");
    expect(css).toContain("body.hud-v2.hud-v2-screen-open .afc-recovery-status-minimized { display: none; }");
  });
});
