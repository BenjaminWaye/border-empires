// Resources map view (a map lens, picked from the minimap's lens button): every empire's territory fill and
// border goes away, and each known resource tile is painted brightly in its resource's colour (the same colour
// as its marker, resourceColor in client-map-display.ts), owned or not. The 2D map, the 3D map and the minimap
// each ask resourceLensTileColor per tile in place of the owner colour; see their call sites.

import { WORLD_HEIGHT, WORLD_WIDTH, tileKey, wrapX, wrapY } from "@border-empires/shared";
import { clampOwnershipBorderWidth } from "../client-ownership-borders/client-ownership-borders.js";
import { drawRememberedBorder2D, rememberedBorderSides } from "../client-tile-borders/client-remembered-borders.js";
import { resourceColor } from "../client-map-display.js";
import type { Tile } from "../client-types.js";

export type ResourceLensState = { readonly showResourceOverlay?: boolean };

/**
 * The owner id a resource tile is painted under in 3D (no real tile has it). The settled edge glow compares
 * owner ids, so each resource tile is outlined on its own rather than merged with same-resource neighbours.
 */
export const resourceLensOwnerId = (resource: Tile["resource"]): string => `resource:${resource ?? ""}`;

/**
 * Undefined while the lens is off (paint ownership as usual). While it is on: the tile's resource colour, or
 * null for a tile without a resource, which then gets no territory paint at all.
 */
export const resourceLensTileColor = (state: ResourceLensState, tile: Pick<Tile, "resource"> | undefined): string | null | undefined => {
  if (!state.showResourceOverlay) return undefined;
  return resourceColor(tile?.resource) ?? null;
};

/** Fill alpha of a resource tile in the 2D map and minimap: well above the ownership tint so it reads as bright. */
export const RESOURCE_LENS_FILL_ALPHA = 0.62;

/** The 2D map's resource tile: a strong fill in the resource colour with a solid inner edge. */
export const drawResourceLensTile2D = (ctx: CanvasRenderingContext2D, color: string, px: number, py: number, size: number): void => {
  ctx.fillStyle = color;
  ctx.globalAlpha = RESOURCE_LENS_FILL_ALPHA;
  ctx.fillRect(px, py, size, size);
  ctx.globalAlpha = 1;
  const edge = Math.max(1, Math.round(size * 0.08));
  ctx.strokeStyle = color;
  ctx.lineWidth = edge;
  ctx.strokeRect(px + edge / 2, py + edge / 2, size - edge, size - edge);
  ctx.lineWidth = 1;
};

/** How the 3D map paints one tile's territory quad, or undefined for none. */
export type OwnershipPaint3D = {
  readonly ownerId: string;
  readonly ownershipState: Tile["ownershipState"];
  /** Set on the Resources lens: the resource colour, used instead of the owner's. */
  readonly color?: string;
};

/**
 * The 3D map's per-tile territory paint. Off the Resources lens: owned land in sight, in its owner's colour.
 * On it: only land in sight with a resource, settled-style in the resource colour under a per-resource
 * pseudo-owner (resourceLensOwnerId); every other tile, owned or not, gets nothing.
 */
export const ownershipPaint3D = (
  state: ResourceLensState,
  tile: Pick<Tile, "resource" | "ownerId" | "ownershipState"> | undefined,
  visibleLand: boolean,
  isOwnedLand: boolean
): OwnershipPaint3D | undefined => {
  const lensColor = resourceLensTileColor(state, tile);
  if (lensColor === undefined) return isOwnedLand && tile?.ownerId ? { ownerId: tile.ownerId, ownershipState: tile.ownershipState } : undefined;
  if (lensColor === null || !visibleLand) return undefined;
  return { ownerId: resourceLensOwnerId(tile?.resource), ownershipState: "SETTLED", color: lensColor };
};

/**
 * The dim tint of explored LAND out of sight, or undefined for none: its last known owner's colour, or on the
 * Resources lens the resource last seen there. A deposit doesn't move, and what drones chart is out of sight as soon
 * as they fly on (fast playtest run 7, pt-explorer: the crystals just charted weren't on the resource map).
 */
export const exploredLandTint = (
  state: ResourceLensState,
  tile: Pick<Tile, "resource" | "ownerId"> | undefined,
  ownerColor: (ownerId: string) => string
): string | undefined => {
  const lensColor = resourceLensTileColor(state, tile);
  if (lensColor !== undefined) return lensColor ?? undefined;
  return tile?.ownerId ? ownerColor(tile.ownerId) : undefined;
};

/** The 2D map's explored LAND out of sight: tinted by exploredLandTint, with the outline of another House's land. */
export const drawExploredLandTint2D = (
  ctx: CanvasRenderingContext2D,
  state: ResourceLensState & { readonly me: string; readonly tiles: ReadonlyMap<string, Tile> },
  tile: Tile,
  ownerColor: (ownerId: string) => string,
  px: number,
  py: number,
  size: number
): void => {
  const tint = exploredLandTint(state, tile, ownerColor);
  if (!tint) return;
  const whole = tile.ownershipState === "SETTLED" || state.showResourceOverlay === true;
  ctx.fillStyle = tint;
  ctx.globalAlpha = whole ? 0.4 : 0.12;
  ctx.fillRect(px, py, whole ? size : size - 1, whole ? size : size - 1);
  ctx.globalAlpha = 1;
  if (state.showResourceOverlay) return; // the lens hides borders
  const sides = rememberedBorderSides(tile, { me: state.me, tiles: state.tiles, keyFor: tileKey, wrapX: (x) => wrapX(x, WORLD_WIDTH), wrapY: (y) => wrapY(y, WORLD_HEIGHT) });
  if (sides) drawRememberedBorder2D(ctx, sides, tint, px, py, size, clampOwnershipBorderWidth(2.5, size));
};
