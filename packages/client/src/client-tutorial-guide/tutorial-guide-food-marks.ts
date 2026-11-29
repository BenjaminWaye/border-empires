// The one check every food-step map mark goes through: is the named action really on offer on that tile
// right now? A mark the player taps must open a menu with the button the card names.
//
// First-15 playtest round 4 (pt-optimiser, 2026-11-29): the Farm Plot step marked (452, 64), a tile
// "Beyond your reach" whose menu had no Farm Plot. The marks were chosen by each step's own scan, and none
// of them asked the reach question the tile menu asks. Every food mark is now filtered here.
//
//   - garrison: your FRONTIER tile inside your reach (or reach-exempt), nothing already under way on it;
//   - expand:   neutral land inside your reach (the food steps only send the player to food they can then garrison);
//   - plot:     an open plot where the tile menu offers Build Farm Plot (farmPlotSiteValid);
//   - explore:  ground the player has never seen (tapping it opens the Explore menu);
//   - pending:  a tile whose claim is already under way (the mark only says "wait for it").
//
// Only tiles the player already knows are read.

import { garrisonBlockedByReach, tileKey } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";

export type GuideFoodMarkAction = "pending" | "garrison" | "expand" | "plot" | "explore";

export type GuideFoodMarkContext = {
  tiles: ReadonlyMap<string, Tile>;
  me: string;
  /** The player's reach border (resolveMyReach: the server's once REACH_UPDATE has arrived). */
  reach: ReadonlySet<string>;
  discovered: ReadonlySet<string>;
};

type Point = { x: number; y: number };

const inOwnReach = (ctx: GuideFoodMarkContext, tile: Tile): boolean => {
  const key = tileKey(tile.x, tile.y);
  return ctx.reach.has(key) && (!tile.reachOwnerId || tile.reachOwnerId === ctx.me);
};

/**
 * True when tapping `tile` offers Build Farm Plot now (farm-plot-tile-actions.ts): your garrisoned plain
 * land, inside your reach, with nothing on it, in the support ring of a garrisoned town of yours.
 */
export const farmPlotSiteValid = (ctx: GuideFoodMarkContext, tile: Tile | undefined): tile is Tile =>
  tile !== undefined &&
  tile.terrain === "LAND" &&
  !tile.fogged &&
  !tile.town &&
  !tile.resource &&
  !tile.economicStructure &&
  !tile.observatory &&
  !tile.siegeBattery &&
  !tile.optimisticPending &&
  tile.ownerId === ctx.me &&
  tile.ownershipState === "SETTLED" &&
  inOwnReach(ctx, tile) &&
  assignedTownForSupportTile(ctx.tiles, tile, ctx.me) !== undefined;

export const guideFoodMarkValid = (ctx: GuideFoodMarkContext, action: GuideFoodMarkAction, at: Point): boolean => {
  const key = tileKey(at.x, at.y);
  if (action === "explore") return !ctx.discovered.has(key);
  const tile = ctx.tiles.get(key);
  if (!tile) return false;
  switch (action) {
    case "pending":
      return true;
    case "garrison":
      return tile.ownerId === ctx.me && tile.ownershipState === "FRONTIER" && !tile.optimisticPending && !garrisonBlockedByReach(tile, inOwnReach(ctx, tile));
    case "expand":
      return !tile.ownerId && tile.terrain === "LAND" && inOwnReach(ctx, tile);
    case "plot":
      return farmPlotSiteValid(ctx, tile);
  }
};
