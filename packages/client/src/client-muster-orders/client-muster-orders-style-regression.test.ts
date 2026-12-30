import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sheetCss = readFileSync(new URL("../client-effort-confirm-sheet/client-effort-confirm-sheet-style.css", import.meta.url), "utf8");
const battleCss = readFileSync(new URL("../client-hud-v2/client-hud-v2-compact-screens.css", import.meta.url), "utf8");

// UI review of the flag-orders PR, seen rendered at 375×740 and 1440×900.
describe("Orders sheet and battle scope styles", () => {
  it("hides any hidden section of the Orders sheet: .effort-section's grid beat [hidden], so the House picker showed under every order", () => {
    expect(sheetCss).toMatch(/\.muster-orders-card \.effort-section\[hidden\] \{ display: none; \}/);
  });

  it("scrolls the Orders sheet inside the screen with Set orders kept in reach: its title was off the top of a phone", () => {
    expect(sheetCss).toMatch(/\.muster-orders-card \{ max-height: calc\(100dvh - 32px\); overflow-y: auto;/);
    expect(sheetCss).toMatch(/\.muster-orders-card \.effort-confirm-actions \{ position: sticky;/);
  });

  // Owner 2026-12-09: the panel previews the order on the map as you pick, so on a phone it keeps to the
  // bottom half and lets taps through to the map above.
  it("keeps the Orders panel to the bottom half of a phone and lets the map above take taps", () => {
    expect(sheetCss).toMatch(/\.muster-orders-overlay \{[^}]*pointer-events: none;/);
    expect(sheetCss).toMatch(/\.muster-orders-overlay > \* \{ pointer-events: auto; \}/);
    expect(sheetCss).toMatch(/\.muster-orders-card \{ max-height: 50dvh; \}/);
  });

  // Playtest 2026-12-30: at 375x667 the buttons covered the effort choice and the order's risk, text showing through.
  it("gives the phone panel half the screen above the tab bar and solid buttons, so nothing is cut off", () => {
    expect(sheetCss).toMatch(/body\.hud-v2-compact \.muster-orders-card \{ max-height: 50dvh;/);
    expect(sheetCss).toMatch(/\.muster-orders-card \.effort-confirm-actions \{ position: sticky;[^}]*background: #0f0d0a;/);
  });

  it("makes a disabled Set orders look disabled, not gold", () => {
    expect(sheetCss).toMatch(/\.muster-orders-card \.effort-confirm-go:disabled[^{]*\{[^}]*background: var\(--v2-well/);
  });

  it("pads the battle screen's Attack scope and Flag distance rows on a phone", () => {
    expect(battleCss).toMatch(/body\.hud-v2-compact \.v2b-flag \{ padding: 10px 12px 0; \}/);
  });
});
