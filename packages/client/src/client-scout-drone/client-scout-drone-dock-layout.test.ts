// Phone layout contract for the scout drone dock. The first version ran 392px wide on a 375px phone,
// cut Go off and covered the manpower gauge (owner, 2026-11-21). happy-dom does not lay out CSS, so,
// like client-hud-v2-compact-bottom-reserve.test.ts, the contract is checked in the sources.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const dockCss = read("./client-scout-drone-dock.css");
const compactCss = read("../client-hud-v2/client-hud-v2-compact.css");
const hudCss = read("./client-scout-drone-hud.css");
const overlaysCss = read("../client-hud-v2/client-hud-v2-compact-overlays.css");

const ruleBody = (css: string, selector: string): string => {
  const at = css.indexOf(`${selector} {`);
  expect(at, `rule for ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
};

const px = (text: string, pattern: RegExp): number => Number(pattern.exec(text)?.[1] ?? Number.NaN);

describe("scout drone dock on a phone", () => {
  it("keeps clear of the manpower gauge and inside the safe areas", () => {
    const dock = ruleBody(dockCss, "body.hud-v2-compact #scout-drone-dock");
    const orbWidth = px(ruleBody(compactCss, "body.hud-v2-compact .hud-v2-orb"), /width:\s*(\d+)px/);
    const orbInset = px(ruleBody(compactCss, "body.hud-v2-compact .hud-v2-orb-slot"), /right:\s*calc\(var\(--v2c-safe-right\)\s*\+\s*(\d+)px\)/);
    const dockLeft = px(dock, /left:\s*calc\(var\(--v2c-safe-left\)\s*\+\s*(\d+)px\)/);
    const reserved = px(dock, /max-width:\s*calc\(100vw - var\(--v2c-safe-left\) - var\(--v2c-safe-right\) - (\d+)px\)/);
    expect(dock).toContain("transform: none");
    // Left gutter + the dock + a gap of at least 8px + the gauge + its inset fit the screen.
    expect(reserved - dockLeft - orbWidth - orbInset).toBeGreaterThanOrEqual(8);
  });

  it("hides the search lens only on a phone, where the dock or report takes its corner", () => {
    expect(dockCss).toContain("body.hud-v2-compact.scout-focus:not(.scout-flying) .hud-v2-lens-btn");
    expect(dockCss).not.toMatch(/(^|\n)body\.scout-(planning|focus) \.hud-v2-lens-btn/);
  });

  // Owner screenshot 2026-12-15: a 7-minute flight hid the search lens, its pill sitting in the lens's corner.
  it("keeps the search lens in flight, the pill beside it and clear of the manpower gauge", () => {
    expect(dockCss).not.toContain("scout-flying .hud-v2-lens-btn");
    const lensRule = ruleBody(compactCss, "body.hud-v2-compact #mini-map-wrap");
    const lensLeft = px(lensRule, /left:\s*calc\(var\(--v2c-safe-left\)\s*\+\s*(\d+)px\)/);
    const lensWidth = px(compactCss, /--v2c-touch:\s*(\d+)px/);
    const flying = ruleBody(hudCss, "body.hud-v2-compact #scout-drone-pill:not(.is-offer)");
    const pillLeft = px(flying, /left:\s*calc\(var\(--v2c-safe-left\)\s*\+\s*(\d+)px\)/);
    const reserved = px(flying, /max-width:\s*calc\(100vw - var\(--v2c-safe-left\) - var\(--v2c-safe-right\) - (\d+)px\)/);
    const orbWidth = px(ruleBody(compactCss, "body.hud-v2-compact .hud-v2-orb"), /width:\s*(\d+)px/);
    const orbInset = px(ruleBody(compactCss, "body.hud-v2-compact .hud-v2-orb-slot"), /right:\s*calc\(var\(--v2c-safe-right\)\s*\+\s*(\d+)px\)/);
    expect(pillLeft - (lensLeft + lensWidth)).toBeGreaterThanOrEqual(8);
    expect(reserved - pillLeft - orbWidth - orbInset).toBeGreaterThanOrEqual(8);
  });

  // Review of PR #3326: on a phone the lens button opens the full-screen map overview, which lives in #hud's
  // stacking context; the body-level flight pill painted over its lens switch, and a tap there framed the drone.
  it("steps the flight pill and refill notice aside while the phone map overview is open", () => {
    const overviewCss = read("../client-hud-v2/client-hud-v2-map-overview.css");
    for (const id of ["#scout-drone-pill", "#scout-refill-notice"]) {
      expect(overviewCss).toContain(`body.hud-v2-compact.v2c-map-overview ${id}`);
    }
  });

  // Review 2026-11-21: a bad edit pasted the brass offer rules (with their infinite animation) into the
  // reduced-motion block, so Reduce Motion made the report card pulse instead of holding still.
  it("stills every scout HUD animation under Reduce Motion", () => {
    const block = hudCss.slice(hudCss.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(block).toMatch(/#scout-report-card \.srs-card,\s*#scout-report-card \.srs-chip,\s*#scout-drone-pill \.sdp-pill\.is-ready,\s*#scout-drone-pill \.sdp-drone \{ animation: none; \}/);
    expect(block).not.toMatch(/animation: sdp-/);
  });

  // Owner screenshot 2026-11-21: in flight, the pill (z 40) sat on the First Contact tip's Center and
  // Got it buttons, since both docked just above the tab bar. While it flies the tip stands above it.
  it("lifts a discovery tip clear of the in-flight pill", () => {
    const pill = ruleBody(hudCss, "body.hud-v2-compact #scout-drone-pill");
    const pillHeight = px(ruleBody(hudCss, "#scout-drone-pill .sdp-pill"), /height:\s*(\d+)px/);
    const pillBottom = px(pill, /bottom:\s*calc\(var\(--v2c-bottom\)\s*\+\s*(\d+)px\)/);
    const lifted = ruleBody(overlaysCss, 'body.hud-v2-compact:has(#scout-drone-pill:not(.is-offer)[style*="flex"]) #discovery-tip-overlay');
    const tipBottom = px(lifted, /bottom:\s*calc\(var\(--v2c-bottom\)\s*\+\s*(\d+)px\)/);
    expect(tipBottom - (pillBottom + pillHeight)).toBeGreaterThanOrEqual(8);
  });

  // First-15 playtest round 2 (2026-11-28): both live in #hud, which the body-level pill and card paint over.
  it("steps the in-flight pill aside while a building is being placed", () => {
    expect(ruleBody(hudCss, 'body:has(#placement-overlay:not([style*="none"])) #scout-drone-pill')).toContain("display: none !important");
  });

  it("lands the report card at the top of the map while a tile sheet is open", () => {
    const lifted = ruleBody(hudCss, "body:has(#hud-v2-tile:not([hidden])) #scout-report-card");
    expect(lifted).toMatch(/top:\s*calc\(var\(--v2c-top/);
    expect(lifted).toContain("bottom: auto");
  });
});
