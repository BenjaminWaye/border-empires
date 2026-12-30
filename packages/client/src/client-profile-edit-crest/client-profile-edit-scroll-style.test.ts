import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Playtest 2026-12-15: on a phone the Edit Name, Colour & Crest dialog kept
// getting stuck. #hud has pointer-events: none and the dialog was not on its
// allow-list, so a swipe that began anywhere but on a button went to the map
// underneath (touch-action: none) and the dialog did not scroll; the crest
// picker was also a scroll box of its own inside the scrolling dialog.
// Reproduced in an emulated iPhone with touch swipes before the fix.

const globalCss = readFileSync(new URL("../style.css", import.meta.url), "utf8");
const overlayCss = readFileSync(new URL("../client-hud/client-hud-profile-edit-overlay.css", import.meta.url), "utf8");
const overlaySource = readFileSync(new URL("../client-hud/client-hud-profile-edit-overlay.ts", import.meta.url), "utf8");
const crestCss = readFileSync(new URL("./client-profile-edit-crest.css", import.meta.url), "utf8");

describe("Edit Name, Colour & Crest scrolls on a phone", () => {
  it("takes touches itself instead of passing them to the map", () => {
    expect(overlaySource).toContain('import "./client-hud-profile-edit-overlay.css";');
    expect(overlayCss).toMatch(/#hud #profile-edit-overlay \{\s*pointer-events: auto;\s*\}/);
  });

  it("scrolls the dialog by vertical touch, without handing the swipe on to the page", () => {
    expect(globalCss.match(/\.profile-edit-modal \{[^}]*\}/)?.[0]).toMatch(/overflow-y: auto;/);
    const modal = overlayCss.match(/#hud #profile-edit-overlay \.profile-edit-modal \{[^}]*\}/)?.[0] ?? "";
    expect(modal).toMatch(/touch-action: pan-y;/);
    expect(modal).toMatch(/overscroll-behavior: contain;/);
  });

  it("gives the crest picker no scroll box of its own inside the dialog", () => {
    const picker = crestCss.match(/\.profile-edit-crest \.crest-picker \{[^}]*\}/)?.[0] ?? "";
    expect(picker).not.toMatch(/overflow/);
    expect(picker).not.toMatch(/max-height/);
  });

  // Playtest 2026-12-28, 375 px: the guide card is on <body>, above everything inside #hud, and covered the form.
  it("puts the guide card away while the dialog is open", () => {
    const rule = overlayCss.match(/body:has\(#profile-edit-overlay \.profile-edit-modal\) :is\(([^)]*)\) \{\s*visibility: hidden !important;\s*\}/)?.[1] ?? "";
    expect(rule.split(", ")).toEqual(expect.arrayContaining(["#tutorial-guide-root", "#tutorial-guide-anchor-outline", "#scout-drone-pill"]));
  });
});
