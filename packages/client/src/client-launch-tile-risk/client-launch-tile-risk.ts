// "If beaten back, you lose the launch tile": the warning every attack screen shows before the player commits.
// The combat rule (apps/simulation/src/runtime-combat-support.ts, originTileHeldByActiveFort): an ATTACK that
// fails hands the tile it launched from to the defender, unless an active fort of the attacker's stands on it.
// Launched from the player's flag on an ally's land, that is the ally's tile (and the flag), unless the ally's fort holds it.
// Nothing said so until the result arrived (2026-11-28 playtest: an attack rated 100% failed and took its
// launch tile; a 731-manpower march ended in "1 tile lost"). A guaranteed capture (undefended frontier, 100%)
// can't fail, so it carries no warning.
import { isFortDefending } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { stakeOnTile, type StakeTile } from "./client-tile-stake.js";

/** True when an active fort of the tile's owner holds it, so a failed attack can't cost it (mirrors the sim). */
export const launchTileHeldByFort = (origin: Pick<Tile, "ownerId" | "fort"> | undefined, nowMs: number): boolean => {
  const fort = origin?.fort;
  if (!fort || !origin.ownerId || fort.ownerId !== origin.ownerId || !isFortDefending(fort)) return false;
  return (fort.disabledUntil ?? 0) <= nowMs;
};

/** The win chance a fight can't lose at: the sim's guaranteed capture reports 1. */
export const CERTAIN_WIN_CHANCE = 0.9995;

/** While its odds load: plain frontier ground is a free capture, anything else (garrisoned, a camp) can hold out. */
export const targetCanHoldOut = (target: Pick<Tile, "ownershipState">): boolean => target.ownershipState !== "FRONTIER";

/** "(9, 10)", or "Ancillary Depot (9, 10)" when a town, AFC or building goes with the tile (the march sheet's words). */
const stakeAt = (origin: Pick<Tile, "x" | "y"> & StakeTile, whose: "your" | "their"): string => {
  const stake = stakeOnTile(origin, whose);
  return `${stake ? `${stake} ` : ""}(${origin.x}, ${origin.y})`;
};

/**
 * " and your flag there with its 3 regiments": your flag on the launch tile is captured with it, regiments and all
 * (sim resolveLostOrigin + muster-capture.ts). Nothing said so (playtest 2026-12-26: "a nasty surprise rule").
 */
const flagStake = (me: string, origin: Pick<Tile, "muster"> | undefined): string => {
  const muster = origin?.muster;
  if (!muster || muster.ownerId !== me) return "";
  const count = muster.regiments?.length ?? 0;
  return count > 0 ? ` and your flag there with its ${count === 1 ? "regiment" : `${count} regiments`}` : " and your flag there";
};

/**
 * The warning for attacking `target` from `origin` at `winChance` (undefined while the odds load), or "" when a
 * loss costs nothing more than manpower: no defender, a certain win, or a fort on the launch tile.
 */
export const launchTileRiskNote = (
  me: string,
  origin: (Pick<Tile, "x" | "y" | "ownerId"> & StakeTile & Partial<Pick<Tile, "muster">>) | undefined,
  target: Pick<Tile, "ownerId" | "ownershipState"> | undefined,
  winChance: number | undefined,
  nowMs = Date.now()
): string => {
  if (!target?.ownerId || target.ownerId === me) return "";
  if (winChance === undefined ? !targetCanHoldOut(target) : winChance >= CERTAIN_WIN_CHANCE) return "";
  if (launchTileHeldByFort(origin, nowMs)) return "";
  // From the player's flag on an ally's land, the ally's tile is the stake (owner decision 2026-12-09).
  if (origin?.ownerId && origin.ownerId !== me) return `If beaten back, your ally loses ${stakeAt(origin, "their")}${flagStake(me, origin) || " and your flag there"} · their fort there prevents it`;
  return origin ? `If beaten back, you lose ${stakeAt(origin, "your")}${flagStake(me, origin)} · a fort there prevents it` : "If beaten back, you lose the launch tile · a fort there prevents it";
};

/** A march fights from whichever tile it reaches, so its warning names no tile. */
export const MARCH_LAUNCH_TILE_RISK = "Each fight beaten back loses the tile it launched from · forts prevent it";

/** Sheet notes joined into one line, skipping empty ones. */
export const joinSheetNotes = (...notes: readonly string[]): string => notes.filter(Boolean).join(" · ");
