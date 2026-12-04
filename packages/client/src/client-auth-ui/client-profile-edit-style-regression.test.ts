import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");

// UI review 2026-12-03: "Update your empire" sits inside #hud, where `#hud input` (white fill) out-ranked the dark
// field styles; its big setup title pushed Save below the card; and phone panels (Settings, AFC) turned navy.
describe("account and profile editor styling", () => {
  it("styles the editor's name field and colour well with selectors that out-rank `#hud input`", () => {
    const css = read("./client-auth-setup-style.css");
    expect(css).toMatch(/#hud \.profile-edit-modal \.auth-style-input \{[^}]*background: rgba\(20, 16, 10/);
    expect(css).toMatch(/#hud \.profile-edit-modal \.auth-color-custom input \{/);
    expect(css).toMatch(/#hud \.profile-edit-modal \.auth-panel-title \{ font-size: clamp\(22px,/);
    expect(css).toMatch(/#hud \.profile-edit-modal \.auth-style-input \{[^}]*font-size: 16px/);
    expect(css).toMatch(/#hud \.profile-edit-modal \.auth-style-input:focus \{[^}]*border-color/);
    expect(css).toMatch(/#hud \.profile-edit-modal \.profile-edit-actions \{[^}]*position: sticky/);
  });

  it("keeps the phone side panel in the panel's own warm colours, not navy", () => {
    const compact = read("../client-hud-v2/client-hud-v2-compact.css");
    const rule = compact.match(/body\.hud-v2-compact #side-panel \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toContain("rgb(43, 32, 21)");
    expect(rule).not.toMatch(/rgb\(11, 19, 32\)|rgb\(3, 7, 14\)/);
  });
});
