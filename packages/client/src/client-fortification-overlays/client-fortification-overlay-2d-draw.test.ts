import * as terrain from "../client-constants.js";
import { describe, expect, it, vi } from "vitest";
import type { Tile } from "../client-types.js";
import { drawFortificationOverlay2D, drawTileFortificationOverlays2D } from "./client-fortification-overlay-2d-draw.js";

const image = { complete: true, naturalWidth: 64 } as unknown as HTMLImageElement;
const HOUR = 3_600_000;
const deps = { tiles: new Map<string, Tile>(), keyFor: (x: number, y: number) => `${x},${y}`, wrapX: (x: number) => x, wrapY: (y: number) => y };

const fakeCtx = () => {
  const ctx = {
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    setLineDash: vi.fn(),
    strokeRect: vi.fn(),
    fillRect: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn()
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, raw: ctx };
};

const beacon = (extra: Record<string, unknown>): Tile =>
  ({ x: 1, y: 1, terrain: "LAND", economicStructure: { ownerId: "me", type: "RELAY_BEACON", ...extra } }) as unknown as Tile;

describe("drawFortificationOverlay2D relay beacon construction", () => {
  it("draws a beacon being built through the construction renderer (clipped phase fill, crew)", () => {
    const { ctx, raw } = fakeCtx();
    const tile = beacon({ status: "under_construction", startedAt: Date.now() - HOUR, completesAt: Date.now() + 7 * HOUR });
    drawFortificationOverlay2D(ctx, tile, "RELAY_BEACON", image, 0, 0, 40, deps, 0);
    expect(raw.clip).toHaveBeenCalledTimes(1);
    expect(raw.fillRect).toHaveBeenCalled(); // crates + crew
  });

  it("also covers a beacon being removed", () => {
    const { ctx, raw } = fakeCtx();
    const tile = beacon({ status: "removing", startedAt: Date.now() - HOUR, completesAt: Date.now() + 7 * HOUR });
    drawFortificationOverlay2D(ctx, tile, "RELAY_BEACON", image, 0, 0, 40, deps, 0);
    expect(raw.clip).toHaveBeenCalledTimes(1);
  });

  it("keeps the flat translucent draw for an active beacon", () => {
    const { ctx, raw } = fakeCtx();
    drawFortificationOverlay2D(ctx, beacon({ status: "active" }), "RELAY_BEACON", image, 0, 0, 40, deps, 0);
    expect(raw.clip).not.toHaveBeenCalled();
    expect(raw.drawImage).toHaveBeenCalledTimes(1);
  });

  it("does not animate an instantly placed beacon (zero-length window)", () => {
    const { ctx, raw } = fakeCtx();
    const now = Date.now();
    drawFortificationOverlay2D(ctx, beacon({ status: "under_construction", startedAt: now, completesAt: now }), "RELAY_BEACON", image, 0, 0, 40, deps, 0);
    expect(raw.clip).not.toHaveBeenCalled();
    expect(raw.drawImage).toHaveBeenCalledTimes(1);
  });

  it("leaves siege camps under construction flat until their own follow-up", () => {
    const { ctx, raw } = fakeCtx();
    const tile = { x: 1, y: 1, terrain: "LAND", siegeBattery: { ownerId: "me", status: "under_construction", variant: "SIEGE_BATTERY", startedAt: Date.now() - HOUR, completesAt: Date.now() + HOUR } } as unknown as Tile;
    drawFortificationOverlay2D(ctx, tile, "SIEGE_BATTERY", image, 0, 0, 40, deps, 0);
    expect(raw.clip).not.toHaveBeenCalled();
    expect(raw.drawImage).toHaveBeenCalledTimes(1);
  });
});

describe("drawFortificationOverlay2D fort construction", () => {
  const fort = (extra: Record<string, unknown>): Tile =>
    ({ x: 1, y: 1, terrain: "LAND", fort: { ownerId: "me", variant: "FORT", ...extra } }) as unknown as Tile;
  const window = () => ({ startedAt: Date.now() - HOUR, completesAt: Date.now() + 7 * HOUR });

  it("draws a fort being built through the phased renderer", () => {
    const { ctx, raw } = fakeCtx();
    drawFortificationOverlay2D(ctx, fort({ status: "under_construction", ...window() }), "FORT", image, 0, 0, 40, deps, 0);
    expect(raw.clip).toHaveBeenCalledTimes(1);
    expect(raw.fillRect).toHaveBeenCalled(); // crates + crew
  });

  it("draws a fort being removed through the phased renderer", () => {
    const { ctx, raw } = fakeCtx();
    drawFortificationOverlay2D(ctx, fort({ status: "removing", ...window() }), "FORT", image, 0, 0, 40, deps, 0);
    expect(raw.clip).toHaveBeenCalledTimes(1);
  });

  it("covers every fort tier", () => {
    for (const kind of ["PALISADE", "TITANIUM_BASTION", "THUNDER_BASTION"] as const) {
      const { ctx, raw } = fakeCtx();
      drawFortificationOverlay2D(ctx, fort({ status: "under_construction", variant: kind, ...window() }), kind, image, 0, 0, 40, deps, 0);
      expect(raw.clip).toHaveBeenCalledTimes(1);
    }
  });

  it("keeps an upgrading fort fully drawn (it is still defending) and only adds the crates and crew", () => {
    const { ctx, raw } = fakeCtx();
    drawFortificationOverlay2D(ctx, fort({ status: "under_construction", upgradingFrom: "PALISADE", ...window() }), "PALISADE", image, 0, 0, 40, deps, 0);
    expect(raw.clip).not.toHaveBeenCalled(); // no phase clipping of the standing fort
    expect(raw.drawImage).toHaveBeenCalledTimes(1); // the standing sprite, once
    expect(raw.fillRect).toHaveBeenCalled(); // crates + crew on top
  });

  it("does not animate an active fort", () => {
    const { ctx, raw } = fakeCtx();
    drawFortificationOverlay2D(ctx, fort({ status: "active" }), "FORT", image, 0, 0, 40, deps, 0);
    expect(raw.clip).not.toHaveBeenCalled();
    expect(raw.fillRect).not.toHaveBeenCalled();
  });
});

it("puts the canvas garrison on the tallest mound at both detail levels", () => {
  const hill = vi.spyOn(terrain, "isHillsTile").mockReturnValue(true);
  const tile: Tile = { x: 10, y: 20, terrain: "LAND", ownershipState: "SETTLED", ownerId: "me" };
  for (const [size, u, v] of [[40, 0.36, 0.416], [80, 0.58, 0.356]] as const) {
    const { ctx, raw } = fakeCtx();
    drawTileFortificationOverlays2D(ctx, tile, 10, 20, size, {
      ...deps, tiles: new Map([["11,20", { x: 11, y: 20, terrain: "LAND" as const }]])
    }, () => undefined);
    expect(raw.translate.mock.calls[0]?.[0]).toBeCloseTo(10 + size * u);
    expect(raw.translate.mock.calls[0]?.[1]).toBeCloseTo(20 + size * v);
    expect(raw.fillRect).toHaveBeenCalled();
  }
  hill.mockRestore();
});

it("draws no bunker on inland or fort-covered garrisoned land", () => {
  const tile: Tile = { x: 10, y: 20, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" };
  const neutral: Tile = { x: 11, y: 20, terrain: "LAND" };
  const fort: Tile = { x: 8, y: 20, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
    fort: { ownerId: "me", status: "active", variant: "FORT" } };
  const tiles = new Map<string, Tile>();
  const draw = () => {
    const { ctx, raw } = fakeCtx();
    drawTileFortificationOverlays2D(ctx, tile, 0, 0, 100, { ...deps, tiles }, () => undefined);
    return raw.translate.mock.calls.length;
  };
  expect(draw()).toBe(0);
  tiles.set("11,20", neutral);
  expect(draw()).toBe(1);
  tiles.set("8,20", fort);
  expect(draw()).toBe(0);
});
