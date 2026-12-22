import { describe, expect, it } from "vitest";

import { createMusterBannerClothMaterials } from "./muster-banner-cloth-material.js";
import { BANNER_CREST_OUTLINE, BANNER_CREST_THREAD, BANNER_PRISM_THREAD, type Rgb } from "./muster-banner-crest-thread.js";

// Seen 2026-12-22 on the real flags: on the yellow House a crest all but
// vanished. Its brass thread was darkened to bronze on light cloth, inside an
// outline of the cloth darkened -- nearly the same brown. A crest's outline is
// now one near-black on every cloth, and its thread stays pale.

const linear = (hex: string): Rgb => {
  const channel = (i: number): number => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return [channel(0), channel(1), channel(2)];
};
const luma = ([r, g, b]: Rgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrast = (a: Rgb, b: Rgb): number => (Math.max(luma(a), luma(b)) + 0.05) / (Math.min(luma(a), luma(b)) + 0.05);

/** The five House colours the flag stories use, yellow among them. */
const HOUSES = ["#d23c3c", "#3a7bd5", "#e0b030", "#46a35a", "#9b59b6"];

const fragment = (): string => {
  const { cloth } = createMusterBannerClothMaterials();
  const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>" };
  cloth.onBeforeCompile(shader as never, undefined as never);
  return shader.fragmentShader;
};

describe("muster banner crest stitching", () => {
  it("separates the thread from every House colour, yellow included, with a dark outline", () => {
    // The outline always stands off the cloth, most of all on the light yellow House;
    // on a dark House the pale thread itself stands off it.
    for (const house of HOUSES) {
      expect(contrast(BANNER_CREST_OUTLINE, linear(house))).toBeGreaterThanOrEqual(2);
      expect(Math.max(contrast(BANNER_CREST_OUTLINE, linear(house)), contrast(BANNER_CREST_THREAD, linear(house)))).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(BANNER_CREST_OUTLINE, linear("#e0b030"))).toBeGreaterThanOrEqual(5);
    for (const thread of [BANNER_CREST_THREAD, ...BANNER_PRISM_THREAD]) expect(contrast(thread, BANNER_CREST_OUTLINE)).toBeGreaterThanOrEqual(6);
    // The old pairing on the yellow House: bronze thread (brass x 0.4) in cloth x 0.45.
    const yellow = linear("#e0b030");
    const bronze: Rgb = linear("#d8b066").map((v) => v * 0.4) as unknown as Rgb;
    const oldOutline: Rgb = yellow.map((v) => v * 0.45) as unknown as Rgb;
    expect(contrast(bronze, oldOutline)).toBeLessThan(1.5);
  });

  it("paints the crest's outline the fixed dark, and stitches it in its own thread, not the banner's darkened brass", () => {
    const glsl = fragment();
    expect(glsl).toContain("const vec3 BANNER_CREST_OUTLINE = vec3(0.050, 0.045, 0.040);");
    expect(glsl).toContain("diffuseColor.rgb = mix(diffuseColor.rgb, BANNER_CREST_OUTLINE, outline * hasCrest);");
    expect(glsl).toContain("vec3 crestThread = mix(BANNER_CREST_THREAD, prismThread, prism);");
    expect(glsl).not.toContain("vec3 crestThread = mix(thread,");
  });
});
