import { Color } from "three";
import { describe, expect, it } from "vitest";
import { addRememberedBorder } from "../client-map-3d-fogged-mist/client-map-3d-remembered-border.js";
import type { OwnershipOverlay } from "../client-map-3d-ownership-overlay.js";
import { drawMiniMapRememberedRivals } from "../client-minimap/client-minimap-tile-layer.js";
import { makeFakeCtx } from "../client-minimap/client-minimap.test-helpers.js";
import { drawExploredLandTint2D } from "../client-resource-lens/client-resource-lens.js";
import type { Tile } from "../client-types.js";
import { rememberedBorderSides } from "./client-remembered-borders.js";

// Fast playtest run 15 (pt-oldphone): a neighbour's explored land was a faint tint with no border on the main map,
// and nothing at all on the overview, once the drone had left.
const land = (x: number, y: number, over: Partial<Tile> = {}): Tile => ({ x, y, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED", fogged: true, ...over });
const mapOf = (list: Tile[]): Map<string, Tile> => new Map(list.map((tile) => [`${tile.x},${tile.y}`, tile]));
const keyFor = (x: number, y: number): string => `${x},${y}`;
const deps = (tiles: Map<string, Tile>) => ({ me: "me", tiles, keyFor, wrapX: (x: number) => x, wrapY: (y: number) => y });

describe("another House's remembered land", () => {
  it("is outlined where it ends, not between its own tiles", () => {
    const tiles = mapOf([land(5, 5), land(6, 5)]);
    expect(rememberedBorderSides(tiles.get("5,5"), deps(tiles))).toEqual({ top: true, right: false, bottom: true, left: true });
  });

  // Round 7 (pt-warlord, pt-grandparent): a drone report led to a House's outer claims, which looked like empty forest.
  it("outlines land only claimed too, with a thinner line, and none between it and the House's garrisoned land", () => {
    const tiles = mapOf([land(5, 5, { ownershipState: "FRONTIER" }), land(6, 5)]);
    expect(rememberedBorderSides(tiles.get("5,5"), deps(tiles))).toEqual({ top: true, right: false, bottom: true, left: true, claim: true });
    expect(rememberedBorderSides(tiles.get("6,5"), deps(tiles))).toEqual({ top: true, right: true, bottom: true, left: true });
    const depth = (claim: boolean): number => {
      const quads: number[][] = [];
      const overlay = { addTile: (...args: unknown[]) => quads.push(args.slice(0, 12) as number[]) } as unknown as OwnershipOverlay;
      const footprint = { x0: 0, x1: 1, z0: 0, z1: 1, corner00Y: 0, corner10Y: 0, corner01Y: 0, corner11Y: 0, isHill: false, hillNeighbors: { north: false, south: false, east: false, west: false }, wx: 5, wy: 5, roadDirs: undefined };
      addRememberedBorder(overlay, footprint, { top: true, right: false, bottom: false, left: false, ...(claim ? { claim: true as const } : {}) }, new Color("#8844cc"));
      return quads[0]![8]!;
    };
    expect(depth(true)).toBeLessThan(depth(false));
  });

  it("leaves out my own land and Insurgents", () => {
    for (const over of [{ ownerId: "me" }, { ownerId: "barbarian-1" }]) {
      const tiles = mapOf([land(5, 5, over)]);
      expect(rememberedBorderSides(tiles.get("5,5"), deps(tiles))).toBeUndefined();
    }
  });

  it("2D: strokes the owner's colour over a dark line", () => {
    const strokes: string[] = [];
    const ctx = { strokeStyle: "", save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, setLineDash() {}, fillRect() {}, stroke() { strokes.push(this.strokeStyle); } };
    const tiles = mapOf([land(5, 5)]);
    drawExploredLandTint2D(ctx as unknown as CanvasRenderingContext2D, { me: "me", tiles }, tiles.get("5,5")!, () => "#8844cc", 0, 0, 20);
    expect(strokes).toEqual(["rgba(8, 12, 20, 0.6)", "#8844cc"]);
    drawExploredLandTint2D(ctx as unknown as CanvasRenderingContext2D, { me: "me", tiles, showResourceOverlay: true }, tiles.get("5,5")!, () => "#8844cc", 0, 0, 20);
    expect(strokes).toHaveLength(2); // the Resources lens hides borders
  });

  it("true 3D: lays one strip along each side where it ends, cut into pieces over a hill", () => {
    const quads: number[][] = [];
    const overlay = { addTile: (...args: unknown[]) => quads.push(args.slice(0, 12) as number[]) } as unknown as OwnershipOverlay;
    const footprint = { x0: 0, x1: 1, z0: 0, z1: 1, corner00Y: 0, corner10Y: 0, corner01Y: 0, corner11Y: 0, isHill: false, hillNeighbors: { north: false, south: false, east: false, west: false }, wx: 5, wy: 5, roadDirs: undefined };
    addRememberedBorder(overlay, footprint, { top: true, right: false, bottom: false, left: true }, new Color("#8844cc"));
    expect(quads).toHaveLength(2);
    quads.length = 0;
    addRememberedBorder(overlay, { ...footprint, isHill: true }, { top: true, right: false, bottom: false, left: false }, new Color("#8844cc"));
    expect(quads).toHaveLength(5);
    expect(Math.min(...quads.flatMap((quad) => [quad[1]!, quad[4]!, quad[7]!, quad[10]!]))).toBeGreaterThan(0);
  });

  it("overview: tinted and outlined in its colour; my own old land is not", () => {
    const ctx = makeFakeCtx();
    drawMiniMapRememberedRivals(ctx, { x0: 0, y0: 0, w: 10, h: 10 }, 100, 100, { me: "me", tiles: mapOf([land(1, 1), land(3, 3, { ownerId: "me" })]), keyFor, overlayColor: () => "#8844cc", withAlpha: (hex, a) => `${hex}@${a}` });
    expect(ctx.fillRectCalls.filter((call) => call.style === "#8844cc@0.4")).toHaveLength(1);
    expect(ctx.fillRectCalls.filter((call) => call.style === "#8844cc")).toHaveLength(4);
  });
});
