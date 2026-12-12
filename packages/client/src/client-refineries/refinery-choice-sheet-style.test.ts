import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./refinery-choice-sheet.css", import.meta.url), "utf8");
const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
};

// A phone screenshot of "Refine at…" with three towns: the whole card scrolled
// and Cancel sat below the fold, so the sheet looked impossible to close.
describe("refinery choice sheet styles", () => {
  it("keeps the card itself from scrolling: a flex column whose overflow is hidden", () => {
    const card = rule(".refinery-sheet-dock .refinery-sheet-card");
    expect(card).toMatch(/display: flex;/);
    expect(card).toMatch(/flex-direction: column;/);
    expect(card).toMatch(/overflow: hidden;/);
  });

  it("scrolls only the list, with a floor so short screens still show choices", () => {
    const list = rule(".refinery-sheet-card .refinery-sheet-options");
    expect(list).toMatch(/overflow-y: auto;/);
    expect(list).toMatch(/min-height: \d+px;/);
    expect(list).toMatch(/overscroll-behavior: contain;/);
  });

  it("gives the close button a 44px tap target", () => {
    const close = rule(".refinery-sheet-close");
    expect(close).toMatch(/width: 44px;/);
    expect(close).toMatch(/height: 44px;/);
  });
});
