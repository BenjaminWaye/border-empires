import { CREST_COSMETIC_IDS } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { crestImage, crestSvgDataUrl, crestSvgDocument } from "./client-crest-image.js";
import { CREST_DEVICES } from "./client-house-crest-art.js";
import { INSIGNIA_FRAME } from "./client-house-crest-insignia.js";

describe("crest images for the map", () => {
  it("are standalone SVG documents of the same device the HUD draws, stroked in the requested colour", () => {
    for (const id of CREST_COSMETIC_IDS) {
      const doc = crestSvgDocument(id, "#ff0000");
      expect(doc).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(doc).toContain('stroke="#ff0000"');
      expect(doc).toContain(`d="${CREST_DEVICES[id]}"`);
      expect(doc).not.toContain(INSIGNIA_FRAME);
      expect(decodeURIComponent(crestSvgDataUrl(id, "#ff0000").split(",")[1] ?? "")).toBe(doc);
    }
  });

  it("stitches the patch form inside the insignia's cut-corner outline", () => {
    const patch = crestSvgDocument("crest-kraken", "#ff0000", "patch");
    expect(patch).toContain(`d="${INSIGNIA_FRAME}"`);
    expect(patch).toContain(`d="${CREST_DEVICES["crest-kraken"]}"`);
    expect(decodeURIComponent(crestSvgDataUrl("crest-kraken", "#ff0000", "patch").split(",")[1] ?? "")).toBe(patch);
  });

  it("draws nothing where there is no Image (a worker or test)", () => {
    expect(crestImage("crest-cog")).toBeUndefined();
  });
});
