// The march card belongs to an army, not to the tile it stood on when the card opened. A marching army steps on every few
// seconds: the card closed under the player's finger, and a march confirmed after "End your protection?" went to the tile
// it had just left, which raised an empty flag there (six-player playtest 2027-01-07, pt-predator).
import type { ClientState } from "../client-state/client-state.js";

type Point = { x: number; y: number };
type ArmyState = Pick<ClientState, "me" | "tiles">;

/** The regiments on your flag at `at`; undefined without any. */
export const armyAt = (state: ArmyState, at: Point): readonly string[] | undefined => {
  const muster = state.tiles.get(`${at.x},${at.y}`)?.muster;
  return muster?.ownerId === state.me && muster.regiments?.length ? muster.regiments.map((regiment) => regiment.id) : undefined;
};

/** Where that army's flag stands now: `from`, or the tile it went on to; undefined once none of it is on a flag. */
export const armyStandsAt = (state: ArmyState, army: readonly string[], from: Point): Point | undefined => {
  const here = (at: Point): boolean => armyAt(state, at)?.some((id) => army.includes(id)) === true;
  if (here(from)) return from;
  for (const tile of state.tiles.values()) if (tile.muster?.regiments?.length && here(tile)) return { x: tile.x, y: tile.y };
  return undefined;
};

/** Moves the open march card's start along with its army. The sheet reads the same point, so its odds and its Go follow. */
export const marchCardFollowsArmy = (state: ArmyState & Pick<ClientState, "pendingArrowGestureConfirm">): void => {
  const pending = state.pendingArrowGestureConfirm;
  if (!pending?.army) return;
  const now = armyStandsAt(state, pending.army, pending.origin);
  if (now) Object.assign(pending.origin, { x: now.x, y: now.y });
};
