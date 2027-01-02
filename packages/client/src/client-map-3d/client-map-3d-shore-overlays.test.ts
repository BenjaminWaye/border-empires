import { expect, it, vi } from "vitest";
import { extendMapShoreOverlays } from "./client-map-3d-shore-overlays.js";
import { OWNERSHIP_SHORE_EDGE_OPACITY } from "../client-map-3d-ownership-shore.js";
import type { ShoreFringe } from "../client-map-3d-shore/client-map-3d-shore-sand.js";

it("carries the ownership tint and fog onto the same beach", () => {
  const fringe: ShoreFringe = { positions: [], seaward: [], polygonVertices: [], polygons: [] };
  const ownership = { extendOntoShore: vi.fn() };
  const fog = { extendOntoShore: vi.fn() };
  extendMapShoreOverlays(fringe, ownership, fog);
  expect(ownership.extendOntoShore).toHaveBeenCalledWith(fringe, OWNERSHIP_SHORE_EDGE_OPACITY);
  expect(fog.extendOntoShore).toHaveBeenCalledWith(fringe);
});
