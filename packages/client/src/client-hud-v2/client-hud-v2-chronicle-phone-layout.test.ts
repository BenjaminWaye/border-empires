// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { CHRONICLE_PEEK_CLASS, peekChronicle } from "./client-hud-v2-chronicle-runtime.js";
import { screen, syncScreenBodyClasses } from "./client-hud-v2-context.js";

// Playtest 2026-11-28 (phone): Chronicle's "Show" opened the tile sheet on top of the Chronicle sheet, and the
// two (plus a garrison prompt) stacked into one unreadable pile. The CSS half is in
// client-hud-v2-panel-overlap-style-regression.test.ts.

describe("Chronicle on a phone", () => {
  it("names the peek class so leaving the screen clears it", () => {
    expect(CHRONICLE_PEEK_CLASS.startsWith("hud-v2-screen-")).toBe(true);
  });

  it("marks the peek on Show and drops it when the screen changes", () => {
    screen.id = "chronicle";
    syncScreenBodyClasses();
    peekChronicle();
    expect(document.body.classList.contains(CHRONICLE_PEEK_CLASS)).toBe(true);
    screen.id = null;
    syncScreenBodyClasses();
    expect(document.body.classList.contains(CHRONICLE_PEEK_CLASS)).toBe(false);
  });
});
