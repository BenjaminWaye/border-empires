// Moving an army across your own land: pick its flag's target, tap a tile of yours, and it walks there
// (apps/simulation regiments/regiment-army-move.ts). No sheet: nothing is fought and nothing is paid.
import { regimentMarchMs } from "@border-empires/shared";
import { aboutTimeText } from "../client-march-arrival/client-march-arrival.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import type { Tile } from "../client-types.js";

type Point = { x: number; y: number };
type MoveState = { me: string; tiles: { get(key: string): Tile | undefined } };
type MoveDeps = { sendGameMessage: (payload: unknown) => boolean; pushFeed: (msg: string, type?: "combat", severity?: "info" | "warn") => void };

/** True for a flag of yours with regiments on it, while regiments are on. */
export const canMoveArmy = (state: MoveState, flag: Point): boolean => {
  const muster = state.tiles.get(`${flag.x},${flag.y}`)?.muster;
  return flagsFillFromRegimentsOnly() && muster?.ownerId === state.me && Boolean(muster.regiments?.length);
};

/** Sends the army to `target` when that is your own land; false leaves the tap to the march sheet. */
export const moveArmyTo = (state: MoveState, flag: Point, target: Point, deps: MoveDeps): boolean => {
  const tile = state.tiles.get(`${target.x},${target.y}`);
  if (!canMoveArmy(state, flag) || tile?.ownerId !== state.me || tile.terrain !== "LAND") return false;
  const sent = deps.sendGameMessage({ type: "SET_MUSTER", x: flag.x, y: flag.y, mode: "MARCH", targetX: target.x, targetY: target.y });
  deps.pushFeed(sent ? `Army moving to (${target.x}, ${target.y}) · ${aboutTimeText(regimentMarchMs(flag.x, flag.y, target.x, target.y))}` : "Not connected: the army stays where it is.", "combat", "warn");
  return true;
};
