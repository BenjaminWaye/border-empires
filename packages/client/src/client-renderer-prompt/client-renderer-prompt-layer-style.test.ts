import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// UI review 2026-11-28: the slow-3D prompt reused the retired guide modal: on desktop (>= 901px) it drew an empty
// decorative illustration panel and capped the title at 10.5ch beside it, so the title broke into four lines.
describe("slow-3D prompt in HUD v2", () => {
  const css = readFileSync(new URL("./client-renderer-prompt-layer.css", import.meta.url), "utf8");
  const rule = (selector: string): string =>
    css.match(new RegExp(`${selector.replace(/[.#:()]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

  it("hides the guide modal's decorative illustration panel", () => {
    expect(css).toMatch(/\.guide-modal::before,\s*body\.hud-v2 #renderer-prompt-overlay \.guide-modal::after \{ display: none; \}/);
  });

  it("lifts the desktop width caps on the title and body", () => {
    expect(rule("body.hud-v2 #renderer-prompt-overlay .guide-title")).toMatch(/max-width:\s*none/);
    expect(rule("body.hud-v2 #renderer-prompt-overlay .guide-body")).toMatch(/max-width:\s*none/);
  });

  it("gives the buttons a readable size instead of .panel-btn's 12px", () => {
    expect(rule("body.hud-v2 #renderer-prompt-overlay .panel-btn")).toMatch(/font-size:\s*1[4-9]px/);
  });
});
