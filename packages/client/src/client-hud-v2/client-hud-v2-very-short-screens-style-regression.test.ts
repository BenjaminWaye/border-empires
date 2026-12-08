// Playtest Run 6 (2026-12-07/08) at 375x420 and 375x300: the Manifest showed a blank strip (tree ~96px, the selected
// item's card 22px) because the screen body was a fixed box that could not scroll. happy-dom does not resolve the
// cascade or media queries, so this guards the stylesheet rules the fix relies on.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const screens = readFileSync(new URL("./client-hud-v2-compact-screens.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The body of the first `@media (max-height: 520px)` block. */
const veryShortBlock = (): string => {
  const start = screens.indexOf("@media (max-height: 520px)");
  expect(start).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let i = screens.indexOf("{", start); i < screens.length; i += 1) {
    if (screens[i] === "{") depth += 1;
    if (screens[i] === "}" && --depth === 0) return screens.slice(start, i + 1);
  }
  return "";
};

const rule = (css: string, selector: string): string => {
  const at = css.indexOf(`${selector} {`);
  return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
};

describe("very short screens", () => {
  it("lets the screen body scroll as a whole", () => {
    expect(rule(veryShortBlock(), "body.hud-v2-compact .v2s-body")).toMatch(/overflow-y:\s*auto/);
  });

  it("leaves the body the only vertical scroller: the tree grows and hands swipes on, never trapping them", () => {
    const tree = rule(veryShortBlock(), "body.hud-v2-compact .v2m-scroll");
    expect(tree).toMatch(/height:\s*auto/);
    expect(tree).toMatch(/overflow-y:\s*hidden/);
    expect(tree).toMatch(/overscroll-behavior:\s*auto/);
  });

  it("gives the selected item's card its own height with Commission pinned, in landscape too", () => {
    const block = veryShortBlock();
    const card = rule(block, "body.hud-v2-compact .v2m-detail");
    expect(card).toMatch(/flex:\s*none/);
    expect(card).toMatch(/max-height:\s*none/);
    expect(rule(block, "body.hud-v2-compact .v2m-detail > .v2s-btn")).toMatch(/position:\s*sticky/);
    expect(block).not.toMatch(/orientation/);
  });
});
