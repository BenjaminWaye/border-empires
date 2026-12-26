import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import type { ClientState, ClientWaypoint } from "../client-state/client-state.js";
import { waypointCancelWirePayload, waypointEnqueueWirePayload } from "../client-waypoint-planner/client-waypoint-persistence.js";

export const findNearestBarbarian = (
  cx: number,
  cy: number,
  radius: number,
  state: Pick<ClientState, "tiles">,
  keyFor: (x: number, y: number) => string
): { x: number; y: number } | undefined => {
  for (let r = 0; r <= radius; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = wrapX(cx + dx, WORLD_WIDTH);
        const y = wrapY(cy + dy, WORLD_HEIGHT);
        const tile = state.tiles.get(keyFor(x, y));
        if (tile?.ownerId === "barbarian-1") return { x, y };
      }
    }
  }
  return undefined;
};

const BARBARIAN_TRACK_RADIUS = 5;

/** A chase whose barbarian left the target tile follows it to where it stands now. Returns the target to plan for. */
export const retargetBarbarianChase = (
  state: ClientState,
  waypoint: ClientWaypoint,
  keyFor: (x: number, y: number) => string,
  sendGameMessage?: (payload: unknown) => boolean
): { x: number; y: number } => {
  const previous = waypoint.target;
  if (!waypoint.trackBarbarian || state.tiles.get(keyFor(previous.x, previous.y))?.ownerId === "barbarian-1") return previous;
  const moved = findNearestBarbarian(previous.x, previous.y, BARBARIAN_TRACK_RADIUS, state, keyFor);
  if (!moved) return previous;
  waypoint.target = moved;
  // The server mirror is keyed by target coordinates -- swap it too, or
  // the durable entry keeps pointing at the barbarian's old position.
  sendGameMessage?.(waypointCancelWirePayload(previous));
  sendGameMessage?.(waypointEnqueueWirePayload(moved, true));
  return moved;
};
