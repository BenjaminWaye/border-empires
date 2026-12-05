// Playtest 2026-11-26: a big town's panel (stats, focus card, bonuses) was taller than a laptop screen and could
// not be scrolled, so its lower sections were cut off. happy-dom does not resolve the cascade, so guard the rules.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const css = read("./client-hud-v2-town-battle.css");
const compact = read("./client-hud-v2-compact-screens.css");
const focusCss = read("./client-hud-v2-town-focus.css");
const townSource = readFileSync(new URL("./client-hud-v2-town.ts", import.meta.url), "utf8");
const rule = (selector: string, sheet = css): string => {
  const match = [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, sel]) => sel!.trim() === selector);
  return match?.[2] ?? "";
};

describe("town panel scrolling", () => {
  it("scrolls the whole left panel and keeps its sections at full height", () => {
    expect(rule(".v2t-left")).toMatch(/overflow-y:\s*auto/);
    expect(rule(".v2t-left > *")).toMatch(/flex-shrink:\s*0/);
  });

  it("keeps the Grow button in view at the panel's foot while scrolling", () => {
    expect(rule(".v2t-grow-wrap")).toMatch(/position:\s*sticky/);
  });

  // Review of #3028: on phones both the Grow foot and a previewed focus's Confirm pinned to the panel's foot and overlapped.
  it("does not pin the Grow button on phones, where a previewed focus pins its Confirm", () => {
    expect(rule("body.hud-v2-compact .v2t-grow-wrap", compact)).toMatch(/position:\s*static/);
  });

  // Playtests 2026-12-04/05: on phones "City ready" showed with no Upgrade button in sight, three sessions running;
  // it sat at the foot of the 34dvh town panel, under the stats, focus card and bonuses.
  it("puts the Upgrade button right under the growth bar on phones", () => {
    const orderOf = (decls: string): number | undefined => {
      const m = /order:\s*(-?\d+)/.exec(decls);
      return m ? Number(m[1]) : undefined;
    };
    const growthOrder = orderOf(rule("body.hud-v2-compact .v2t-growth", focusCss));
    expect(growthOrder).toBeDefined();
    expect(orderOf(rule("body.hud-v2-compact .v2t-grow-wrap", compact))).toBe(growthOrder);
    // Equal order keeps DOM order: the growth block must come first, then the button, ahead of the focus card (order -1).
    expect(orderOf(rule("body.hud-v2-compact .v2tf", focusCss))).toBeGreaterThan(growthOrder!);
    expect(townSource.indexOf('class="v2t-growth"')).toBeLessThan(townSource.indexOf('class="v2t-grow-wrap"'));
  });
});
