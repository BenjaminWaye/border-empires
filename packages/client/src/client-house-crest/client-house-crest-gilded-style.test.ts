import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./client-house-crest-gilded.css", import.meta.url), "utf8");

describe("gilded crest motion", () => {
  it("stops every motion for players who ask for reduced motion", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.is-gilded \.crest-anim, \.is-gilded \.crest-relic::after \{ animation: none; \}/);
  });

  it("starts each motion from the wall-clock phase the SVG carries", () => {
    expect(css).toMatch(/animation-delay: calc\(var\(--crest-t, 0s\) - var\(--crest-d, 0s\)\);/);
  });

  it("edges the gold in dark bronze, so it reads on a yellow House colour", () => {
    expect(css).toMatch(/\.house-crest-glyph\.is-gilded \{[^}]*drop-shadow\(0 0 0\.6px #2a1500\)/);
  });
});
