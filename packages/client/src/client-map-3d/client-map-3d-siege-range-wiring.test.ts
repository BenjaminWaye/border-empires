import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Review of #3328: the 3D siege range outline was fed from the Aether
// overlay's addTile, which the per-tile loop only reaches after skipping
// fogged, sea and mountain tiles, so the 3D outline had holes the 2D one
// doesn't. It must be fed before the first of those skips.
describe("3D siege range outline wiring", () => {
  it("feeds every explored tile, before the fog / sea / mountain branches", () => {
    const source = readFileSync(fileURLToPath(new URL("./client-map-3d.ts", import.meta.url)), "utf8");
    const feed = source.indexOf("siegeRangeOverlay.addTile(");
    const fogSkip = source.indexOf('if (visibility === "fogged" && !revealWholeMapInTrue3DMode) {');
    const unexploredSkip = source.indexOf('if (visibility === "unexplored" && !revealWholeMapInTrue3DMode) continue;');
    expect(feed).toBeGreaterThan(-1);
    expect(fogSkip).toBeGreaterThan(-1);
    expect(feed).toBeGreaterThan(unexploredSkip);
    expect(feed).toBeLessThan(fogSkip);
  });
});
