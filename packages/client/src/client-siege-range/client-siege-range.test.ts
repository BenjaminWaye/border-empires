import { describe, expect, it, vi } from "vitest";
import { SIEGE_RANGE_BY_VARIANT } from "@border-empires/shared";

const OUTPOST_AURA_RADIUS = SIEGE_RANGE_BY_VARIANT.SIEGE_TOWER; // the engines below are Siege Towers
import type { Tile } from "../client-types.js";
import { drawSiegeRangeTile2D, ownSiegeRangeField, siegeRangeChevronAt, siegeRangeEdges } from "./client-siege-range.js";

const engine = (x: number, y: number, ownerId: string, status: "active" | "under_construction" = "active", tileOwner = ownerId): Tile => ({
  x, y, terrain: "LAND", ownerId: tileOwner, ownershipState: "SETTLED", siegeBattery: { ownerId, status, variant: "SIEGE_TOWER" }
});

let revision = 0;
const stateWith = (tiles: Tile[], me = "me") => ({
  me,
  tiles: new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile])),
  tilesRevision: (revision += 1),
  chunkFullCount: 0
});

describe("ownSiegeRangeField", () => {
  // Owner ask 2026-12-15: the player must see their siege range without
  // selecting the engine (menus cover the map on a phone).
  it("covers the square of OUTPOST_AURA_RADIUS around each of my active engines", () => {
    const field = ownSiegeRangeField(stateWith([engine(20, 20, "me")]));
    const side = OUTPOST_AURA_RADIUS * 2 + 1;
    expect(field.size).toBe(side * side);
    expect(field.has(`${20 + OUTPOST_AURA_RADIUS},${20 - OUTPOST_AURA_RADIUS}`)).toBe(true);
    expect(field.has(`${20 + OUTPOST_AURA_RADIUS + 1},20`)).toBe(false);
  });

  it("ignores rivals' engines, engines still being built, and engines on a tile I lost", () => {
    const field = ownSiegeRangeField(stateWith([engine(20, 20, "rival"), engine(40, 40, "me", "under_construction"), engine(60, 60, "me", "active", "rival")]));
    expect(field.size).toBe(0);
  });

  it("draws each tier at its own range and leaves dormant engines out", () => {
    const battery: Tile = { ...engine(20, 20, "me"), siegeBattery: { ownerId: "me", status: "active", variant: "SIEGE_BATTERY" } };
    const dread: Tile = { ...engine(60, 60, "me"), siegeBattery: { ownerId: "me", status: "active", variant: "DREAD_TOWER" } };
    const field = ownSiegeRangeField(stateWith([battery, dread]));
    expect(field.size).toBe(11 * 11 + 15 * 15);
    const dormant = { ...stateWith([battery, dread]), dormantStructures: [{ key: "60,60:siegeBattery", resources: [] }] };
    expect(ownSiegeRangeField(dormant).size).toBe(11 * 11);
  });

  it("merges overlapping engines into one area", () => {
    const field = ownSiegeRangeField(stateWith([engine(20, 20, "me"), engine(22, 20, "me")]));
    const side = OUTPOST_AURA_RADIUS * 2 + 1;
    expect(field.size).toBe((side + 2) * side);
  });
});

describe("siegeRangeEdges", () => {
  it("marks only the sides where the range ends", () => {
    const field = ownSiegeRangeField(stateWith([engine(20, 20, "me")]));
    const r = OUTPOST_AURA_RADIUS;
    expect(siegeRangeEdges(20, 20, field)).toEqual({ north: false, east: false, south: false, west: false });
    expect(siegeRangeEdges(20 + r, 20 - r, field)).toEqual({ north: true, east: true, south: false, west: false });
    expect(siegeRangeEdges(20 + r + 1, 20, field)).toEqual({ north: false, east: false, south: false, west: false });
  });

  it("puts an arrowhead on every third tile of a straight run", () => {
    const north = [0, 1, 2, 3, 4, 5].filter((x) => siegeRangeChevronAt(x, 7, "north"));
    expect(north).toEqual([1, 4]);
    expect([0, 1, 2, 3].filter((y) => siegeRangeChevronAt(9, y, "east"))).toEqual([1]);
  });
});

describe("drawSiegeRangeTile2D", () => {
  const fakeCtx = () => ({
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), setLineDash: vi.fn(),
    globalAlpha: 1, strokeStyle: "", lineWidth: 1, lineCap: "butt", lineDashOffset: 0
  });

  it("draws a dashed edge (and an arrowhead where due) only on the range's outer tiles", () => {
    const field = ownSiegeRangeField(stateWith([engine(20, 20, "me")]));
    const inner = fakeCtx();
    drawSiegeRangeTile2D(inner as unknown as CanvasRenderingContext2D, { x: 20, y: 20 }, field, 0, 0, 32);
    expect(inner.stroke).not.toHaveBeenCalled();
    // North edge at x = 22 (22 mod 3 = 1): dashes plus an arrowhead.
    const edge = fakeCtx();
    drawSiegeRangeTile2D(edge as unknown as CanvasRenderingContext2D, { x: 22, y: 20 - OUTPOST_AURA_RADIUS }, field, 0, 0, 32);
    expect(edge.stroke).toHaveBeenCalledTimes(2);
    expect(edge.setLineDash).toHaveBeenCalledWith([32 * 0.3, 32 * 0.2]);
  });
});
