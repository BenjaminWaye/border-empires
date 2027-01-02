// A flag that can fall before its regiments arrive. Six-player playtest 2026-12-29 (pt-oldphone): the guide had him
// raise his flag on the tile beside an Insurgent camp, twice; the camp took it both times while the regiments
// gathered, and nothing had said it could. Ungarrisoned land has no soldiers of its own, so an enemy next door walks in
// until a regiment stands there.
import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";

type LandTile = { x: number; y: number; ownerId?: string | undefined; ownershipState?: string | undefined; muster?: { regiments?: readonly unknown[] | undefined } | undefined };
type ExposedState = { me: string; tiles: { get(key: string): LandTile | undefined }; allies?: readonly string[] | undefined };

export const EXPOSED_FLAG_NOTE = "Enemy next door: it can fall before a regiment stands here.";
/** One regiment alone beside an enemy (six-player playtest 2026-12-31: a parked one was attacked by the camp next to it, unwarned). */
export const LONE_REGIMENT_NOTE = "Enemy next door: it can attack this regiment.";
export const EXPOSED_FLAG_SHORT = "Enemy next door · can fall";

/** True for ungarrisoned land with an enemy on one of its eight neighbours, while regiments are on. */
export const landIsExposed = (state: ExposedState, tile: LandTile): boolean => {
  if (!flagsFillFromRegimentsOnly() || tile.ownershipState === "SETTLED") return false;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const owner = dx === 0 && dy === 0 ? undefined : state.tiles.get(`${wrapX(tile.x + dx, WORLD_WIDTH)},${wrapY(tile.y + dy, WORLD_HEIGHT)}`)?.ownerId;
      if (owner && owner !== state.me && !state.allies?.includes(owner)) return true;
    }
  }
  return false;
};

/** The warning for your flag beside an enemy while no regiment stands on it, or one alone; "" with two or more. */
export const exposedFlagNote = (state: ExposedState, tile: LandTile): string => {
  const count = tile.muster?.regiments?.length ?? 0;
  if (count > 1 || !landIsExposed(state, tile)) return "";
  return count === 0 ? EXPOSED_FLAG_NOTE : LONE_REGIMENT_NOTE;
};
