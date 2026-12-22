import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./client-house-threads.css", import.meta.url), "utf8");
const rule = (selector: string): string => css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.#()]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

// Run 7 Day 15 (diplomat, 375x560 and 375x667): with a truce or oath row above the thread, the reply box sat under
// the tab bar. Rendered with the real stylesheets: the list's 120px floor pushed the composer 97px past the body.
describe("house thread on a short phone", () => {
  it("lets the list shrink to a small floor", () => {
    const list = rule(".v2h-list");
    expect(Number(list.match(/min-height:\s*(\d+)px/)?.[1])).toBeLessThanOrEqual(96);
  });
  it("scrolls the screen body while the thread is open, and the thread never shrinks under its content", () => {
    expect(rule(".v2s-body.v2d-thread-open")).toMatch(/overflow-y:\s*auto/);
    expect(rule(".v2d-thread-open .v2h-thread")).toMatch(/flex:\s*1 0 auto/);
  });
  it("pins the composer to the foot of the thread, opaque", () => {
    const composer = rule(".v2h-composer");
    expect(composer).toMatch(/position:\s*sticky/);
    expect(composer).toMatch(/bottom:\s*0/);
    expect(composer).toMatch(/background:\s*var\(--v2-ink-solid\)/);
    // Its slot is no box, or sticky could only move it within the slot itself.
    expect(rule("#v2h-composer")).toMatch(/display:\s*contents/);
  });
});
