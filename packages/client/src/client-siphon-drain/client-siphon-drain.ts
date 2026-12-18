import { isSiphonModeSabotage } from "@border-empires/shared";
import type { Tile } from "../client-types.js";

// Shared rules for drawing a Siphon drain (docs/game-mechanics.md "Siphon").
// A Siphon redirects a tile's output to the caster's Aether Tower; it doesn't
// break anything, so both renderers show it as electricity rather than as a
// "disabled" cross: sparks crackling across each drained tile, and a current
// running along the ground from the tile to the tower. The bolt shapes are in
// client-siphon-drain-bolts.ts.

/** True while `tile` is being drained (siphon-mode stamps never expire on their own). */
export const tileIsSiphonDrained = (tile: Pick<Tile, "sabotage">, nowMs: number): boolean =>
  Boolean(tile.sabotage && tile.sabotage.endsAt > nowMs);

/** The caster tower's world tile for a drained tile, or undefined for a legacy timed stamp with no tower. */
export const siphonDrainTowerTile = (tile: Pick<Tile, "sabotage">): { x: number; y: number } | undefined => {
  if (!isSiphonModeSabotage(tile.sabotage)) return undefined;
  const [xText, yText] = tile.sabotage.observatoryTileKey.split(",");
  const x = Number(xText);
  const y = Number(yText);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
};
