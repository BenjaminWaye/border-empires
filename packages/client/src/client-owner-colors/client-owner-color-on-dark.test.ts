import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MIN_CONTRAST_ON_DARK, contrastOnDark, ownerColorOnDark } from "./client-owner-color-on-dark.js";

// Regression (fast playtest run 6, pt-oldphone): a dark-red House's relic tab could not be read on the near-black panel.
describe("ownerColorOnDark", () => {
  it.each(["#7a1f24", "#1f2a7a", "#000000", "#711"])("lightens %s until it reads", (color) => {
    expect(contrastOnDark(ownerColorOnDark(color))).toBeGreaterThanOrEqual(MIN_CONTRAST_ON_DARK);
  });
  it("keeps the hue: a dark red stays mostly red", () => {
    const value = parseInt(ownerColorOnDark("#7a1f24").slice(1), 16);
    expect((value >> 16) & 0xff).toBeGreaterThan(((value >> 8) & 0xff) + 40);
  });
  it("leaves a bright colour, and anything that isn't hex, alone", () => {
    expect(ownerColorOnDark("#f2c94c")).toBe("#f2c94c");
    expect(ownerColorOnDark("hsl(20 70% 60%)")).toBe("hsl(20 70% 60%)");
  });
  it("is what the relic plates and card use", () => {
    const source = readFileSync(new URL("../client-relic-overlay/relic-site-plates.ts", import.meta.url), "utf8");
    expect(source.match(/"--relic-owner", plate\.ownerId \? ownerColorOnDark\(/g)).toHaveLength(2);
  });
});
