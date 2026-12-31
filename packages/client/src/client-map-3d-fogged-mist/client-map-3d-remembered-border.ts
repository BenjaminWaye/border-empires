import { Color, type Scene } from "three";
import { HEIGHTFIELD_HILLS_ELEVATION_BONUS } from "../client-map-3d-heightfield/client-map-3d-heightfield.js";
import { hillBumpsWithCorridorAt, hillShapeHeight } from "../client-map-3d-hill-shape.js";
import { createOwnershipOverlay, type OwnershipOverlay } from "../client-map-3d-ownership-overlay.js";
import { FOG_TINT_RENDER_ORDERS } from "../client-map-3d-render-order.js";
import type { BorderSides } from "../client-tile-borders/client-remembered-borders.js";
import type { FoggedOverlayTile } from "./client-map-3d-fogged-tile-overlay.js";

// True 3D's outline of a House's remembered land (client-remembered-borders.ts): a flat strip along each side where
// the land ends, lying on the ground or following the hill's own curve.

/** Strip width, in tiles. */
const STRIP = 0.11;
/** The same for land only claimed, not garrisoned. */
const CLAIM_STRIP = 0.055;
/** A strip over a hill is cut into this many pieces, so it follows the dome instead of sinking into it. */
const HILL_PIECES = 5;
const LIFT = 0.02;
const RENDER_ORDER_AFTER_TINT = 0.0035;

export const createRememberedBorderOverlay = (scene: Scene, maxTiles: number): OwnershipOverlay =>
  createOwnershipOverlay(scene, maxTiles * 3, { settled: 0.92, frontier: 0.92 }, undefined, { settled: "normal", frontier: "normal" }, {
    settled: FOG_TINT_RENDER_ORDERS.settled + RENDER_ORDER_AFTER_TINT,
    frontier: FOG_TINT_RENDER_ORDERS.frontier + RENDER_ORDER_AFTER_TINT
  });

export const addRememberedBorder = (overlay: OwnershipOverlay, tile: FoggedOverlayTile, sides: BorderSides, color: Color): void => {
  const bumps = tile.isHill ? hillBumpsWithCorridorAt(tile.wx, tile.wy, tile.hillNeighbors) : undefined;
  const at = (fx: number, fz: number): [number, number, number] => {
    const near = tile.corner00Y + (tile.corner10Y - tile.corner00Y) * fx;
    const far = tile.corner01Y + (tile.corner11Y - tile.corner01Y) * fx;
    const dome = bumps ? HEIGHTFIELD_HILLS_ELEVATION_BONUS * hillShapeHeight(fx - 0.5, fz - 0.5, bumps, tile.wx, tile.wy, tile.roadDirs) + LIFT : 0;
    return [tile.x0 + (tile.x1 - tile.x0) * fx, near + (far - near) * fz + LIFT + dome, tile.z0 + (tile.z1 - tile.z0) * fz];
  };
  const width = sides.claim ? CLAIM_STRIP : STRIP;
  const pieces = tile.isHill ? HILL_PIECES : 1;
  const strip = (fx0: number, fx1: number, fz0: number, fz1: number): void => {
    const alongX = fx1 - fx0 > fz1 - fz0;
    for (let i = 0; i < pieces; i += 1) {
      const a = i / pieces, b = (i + 1) / pieces;
      const [ax, bx, az, bz] = alongX ? [fx0 + (fx1 - fx0) * a, fx0 + (fx1 - fx0) * b, fz0, fz1] : [fx0, fx1, fz0 + (fz1 - fz0) * a, fz0 + (fz1 - fz0) * b];
      overlay.addTile(...at(ax, az), ...at(bx, az), ...at(ax, bz), ...at(bx, bz), color, false);
    }
  };
  if (sides.top) strip(0, 1, 0, width);
  if (sides.bottom) strip(0, 1, 1 - width, 1);
  if (sides.left) strip(0, width, 0, 1);
  if (sides.right) strip(1 - width, 1, 0, 1);
};
