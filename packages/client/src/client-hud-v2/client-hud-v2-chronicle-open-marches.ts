// Marches the player left running that have not reached their target, for the "Since you last looked" headline.
// Fast playtest run 9 (pt-predator): a march ate a whole day of refills, stopped short of its town, and nothing said so.

import { WORLD_HEIGHT, WORLD_WIDTH, wrappedChebyshevDistance } from "@border-empires/shared";
import { isPlanetaryDefenseCampTile } from "../client-planetary-defense-style.js";
import type { Tile } from "../client-types.js";
import type { HeadlinePart } from "./client-hud-v2-chronicle-headline-figures.js";

export type OpenMarch = { x: number; y: number; name: string; tilesShort: number };

/** Lines before the headline would crowd out the rest. */
const OPEN_MARCHES_SHOWN = 2;

/**
 * The player's marches ordered before `since` whose target is not theirs, nearest to done first: flags still marching,
 * and flags whose march ended for want of a route after `stoppedAfter` (the simulation puts those back on Hold).
 */
export const openMarches = (tiles: ReadonlyMap<string, Tile>, me: string, since: number, stoppedAfter: number): OpenMarch[] => {
  const targets = new Map<string, { x: number; y: number }>();
  for (const { muster } of tiles.values()) {
    if (!muster || muster.ownerId !== me || muster.setAt === undefined || muster.setAt >= since) continue;
    const stopped = muster.marchStopped && muster.marchStopped.at > stoppedAfter ? muster.marchStopped : undefined;
    const x = muster.mode === "MARCH" ? muster.targetX : stopped?.x;
    const y = muster.mode === "MARCH" ? muster.targetY : stopped?.y;
    if (x === undefined || y === undefined) continue;
    const key = `${x},${y}`;
    if (tiles.get(key)?.ownerId !== me) targets.set(key, { x, y });
  }
  if (targets.size === 0) return [];
  const own = [...tiles.values()].filter((tile) => tile.ownerId === me);
  if (own.length === 0) return [];
  return [...targets].map(([key, { x, y }]) => {
    const tile = tiles.get(key);
    const name = tile?.town?.name ?? (isPlanetaryDefenseCampTile(tile) ? "the Insurgent camp" : `(${x}, ${y})`);
    const tilesShort = own.reduce((least, at) => Math.min(least, wrappedChebyshevDistance(at.x, at.y, x, y, WORLD_WIDTH, WORLD_HEIGHT)), Number.POSITIVE_INFINITY);
    return { x, y, name, tilesShort };
  }).sort((a, b) => a.tilesShort - b.tilesShort);
};

/** "March on Aelmere Rise: 3 tiles short · 1,525 manpower spent on all attacks." The cost is every attack's, so the last line carries it. */
export const openMarchParts = (marches: readonly OpenMarch[], attackCost: number): HeadlinePart[][] => {
  const shown = marches.slice(0, OPEN_MARCHES_SHOWN);
  const cost = Math.round(attackCost);
  return shown.map((march, i): HeadlinePart[] => [
    { text: "March on " },
    { text: march.name, at: { x: march.x, y: march.y } },
    { text: `: ${march.tilesShort} tile${march.tilesShort === 1 ? "" : "s"} short${i === shown.length - 1 && cost > 0 ? ` · ${cost.toLocaleString("en-US")} manpower spent on all attacks` : ""}.` }
  ]);
};
