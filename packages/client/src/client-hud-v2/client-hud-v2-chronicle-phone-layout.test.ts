// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { coverFromBottom, measuredCompactFocusRowOffset } from "./client-hud-v2-compact-camera.js";
import { CHRONICLE_DRAWER_SELECTOR } from "./client-hud-v2-context.js";

// Playtest 2026-11-28 (phone): a tile sheet opened from the Chronicle stacked on the Chronicle sheet. The Chronicle now
// hides while a tile sheet is up (CSS half: client-hud-v2-panel-overlap-style-regression.test.ts); these pin the camera
// so Show frames the tile above the tile sheet, not above a Chronicle that is about to vanish.
const VIEWPORT = 800;

/** A bottom panel whose top edge is `top` px down the viewport. */
const panel = (cls: string, top: number, style = ""): HTMLElement => {
  const el = document.createElement("aside");
  el.className = cls;
  el.setAttribute("style", style);
  el.getBoundingClientRect = () => ({ top, bottom: VIEWPORT, height: VIEWPORT - top, left: 0, right: 375, width: 375, x: 0, y: top, toJSON: () => ({}) });
  document.body.append(el);
  return el;
};

afterEach(() => {
  document.body.innerHTML = "";
  document.body.className = "";
});

describe("phone camera around the Chronicle sheet", () => {
  it("counts a visible Chronicle sheet as cover", () => {
    panel("v2c-drawer", 100);
    expect(coverFromBottom(document, VIEWPORT)).toBe(700);
  });

  it("skips a Chronicle sheet hidden for a tile sheet: it keeps its box but covers nothing", () => {
    panel("v2c-drawer", 100, "visibility: hidden");
    expect(coverFromBottom(document, VIEWPORT)).toBe(0);
  });

  it("frames Show for the tile sheet that replaces the Chronicle, not the full-height Chronicle", () => {
    // A portrait phone: landscape docks the panels to the side and the camera offset is 0.
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: VIEWPORT });
    document.body.classList.add("hud-v2-compact");
    panel("v2c-drawer", 100);
    const withChronicle = measuredCompactFocusRowOffset(40, document, VIEWPORT);
    const forTileSheet = measuredCompactFocusRowOffset(40, document, VIEWPORT, { ignoreBottomCovers: [CHRONICLE_DRAWER_SELECTOR] });
    expect(withChronicle).toBe(Math.round(700 / 2 / 40));
    // No tile sheet on screen yet: the 40% a selection's sheet is assumed to cover.
    expect(forTileSheet).toBe(Math.round((VIEWPORT * 0.4) / 2 / 40));
  });

  it("frames a Chronicle Show between the top bar and its bar: no tile sheet is coming", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: VIEWPORT });
    document.body.classList.add("hud-v2-compact");
    panel("v2c-showing", 700);
    expect(measuredCompactFocusRowOffset(40, document, VIEWPORT, { noTileSheet: true })).toBe(Math.round(100 / 2 / 40));
    // A plain selection still assumes the tile sheet it opens.
    expect(measuredCompactFocusRowOffset(40, document, VIEWPORT)).toBe(Math.round((VIEWPORT * 0.4) / 2 / 40));
  });
});
