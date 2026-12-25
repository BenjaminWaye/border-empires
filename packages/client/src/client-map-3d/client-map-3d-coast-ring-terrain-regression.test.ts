import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

// The fog's first ring (unexplored tiles touching explored land) is reported
// as "fogged" so its ground draws under the unexplored storm's see-through
// coast band (withUnexploredCoastRingAsFogged). The fogged branch of the
// per-tile loop `continue`s before mountains and forests, so without an
// explicit carve-out the ring showed bare, flat ground. Guarded at source
// level because the per-tile loop needs a live WebGL context to run.
const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, "client-map-3d.ts"), "utf8");
const terrainRulesSource = readFileSync(join(here, "client-map-3d-terrain-tile-rules.ts"), "utf8");
const fogOverlaysSource = readFileSync(join(here, "../client-map-3d-fogged-mist/client-map-3d-fog-overlays.ts"), "utf8");

describe("first fog ring loads its natural terrain in 3D", () => {
  it("routes visibility through the coast-ring wrapper for both the terrain and the per-tile loop", () => {
    expect(source).toMatch(/const \{ visibilityAt, isExploredForHeightfield \} = terrainVisibilityLookups\(/);
    expect(terrainRulesSource).toMatch(/const visibilityAt = withUnexploredCoastRingAsFogged\(/);
    expect(source).toMatch(/const visibility = visibilityAt\(wx, wy\);/);
  });

  it("prints a ring tile like remembered land unless it touches land in sight", () => {
    const fogBranchStart = source.indexOf('if (visibility === "fogged" && !revealWholeMapInTrue3DMode) {');
    const flag = source.indexOf('const printAsFogged = deps.tileVisibilityStateAt(wx, wy, tile) !== "unexplored" || !hasLiveNeighbour(', fogBranchStart);
    expect(flag).toBeGreaterThan(fogBranchStart);
    // A full-colour ring beside faded remembered land read as a bright strip
    // (and before that, a darkened ring beside live land read as a hole).
    expect(source).toContain("if (printAsFogged) addFoggedOverlayTile(fogDarkenOverlay, fogTile, fogWash);");
  });

  it("fits both fog overlays, on the ground, to the fogged mist's edge", () => {
    // Drawing the wash on the raised mist sheet instead shifted it off its
    // tiles (parallax) and over the owner tint and placement previews.
    expect(source).toContain("createFogOverlays(scene, MAX_VISIBLE_TILES, atmosphere.foggedMist.edgeUniforms, atmosphere.foggedMist.hazeUniforms);");
    expect(fogOverlaysSource).toContain('applyFoggedEdgeClipToOverlay(fogDarkenOverlay, edgeUniforms, "alpha");');
    expect(fogOverlaysSource).toContain('applyFoggedEdgeClipToOverlay(fogOwnershipOverlay, edgeUniforms, "multiply");');
  });

  it("keeps natural terrain (mountains and forests) on every fogged tile, ring included", () => {
    const fogBranchStart = source.indexOf('if (visibility === "fogged" && !revealWholeMapInTrue3DMode) {');
    const features = source.indexOf("// Natural terrain is not live data, so it stays", fogBranchStart);
    expect(features).toBeGreaterThan(fogBranchStart);
    const block = source.slice(features, source.indexOf("continue;", features));
    expect(block).toContain("mountainMassifs.addInstance(");
    expect(block).toContain("shouldDrawForestInstance(standingForest, tile)"); // forest, less any trees a Worldbreaker crater took
    expect(source).not.toContain("forest.addSparseLeafInstance("); // Single trees are real resource overlays.
    expect(block).not.toMatch(/if \((isFogRing|printAsFogged)\)/); // every fogged tile, not just some
  });

  it("dims remembered land, features and (non-ring) sea in the fogged slate", () => {
    expect(source).toContain("const fogWash = new Color(FOGGED_WASH), fogFeatureTint = new Color(FOGGED_FEATURE_TINT);");
    // A normal-blend wash, not a multiply: a multiply can only darken, which left remembered grass dark olive.
    expect(fogOverlaysSource).toContain('{ settled: FOGGED_WASH_OPACITY, frontier: FOGGED_WASH_OPACITY }, undefined, { settled: "normal", frontier: "normal" }');
    expect(source).toContain("const featureTint = printAsFogged ? fogFeatureTint : undefined;");
    expect(source).toContain("mountainMassifs.addInstance(x, z, surfaceY, wx, wy, featureTint)");
    expect(source).not.toContain("tmpBlack");
    expect(source).toContain("deps.wrapX, deps.wrapY), wx, wy, printAsFogged);");
  });
});
