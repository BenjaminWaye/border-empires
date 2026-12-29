import { isSeaTerrain, PLANETARY_DEFENSE_DISPLAY_NAME, type WaypointPlan } from "@border-empires/shared";
import { keyForTile } from "../client-app-runtime-utils.js";
import { isPlanetaryDefenseOwnerId } from "../client-planetary-defense-style.js";
import type { ClientState, ClientWaypoint } from "../client-state/client-state.js";
import { waypointBarrierNotice } from "../client-waypoint-planner/client-waypoint-planner.js";
import { persistWaypointQueueForPlayer, waypointCancelWirePayload } from "../client-waypoint-planner/client-waypoint-persistence.js";

type WaypointPushFeed = (message: string, type?: "combat" | "mission" | "error" | "info" | "alliance" | "tech", severity?: "info" | "success" | "warn" | "error") => void;

/** Names who holds the target, when known: Insurgents took a town mid-march and "no way there" read as a broken route (fast playtest run 3, pt-oldphone). */
const waitingReason = (state: Pick<ClientState, "tiles" | "me"> & Partial<Pick<ClientState, "playerNames">>, target: { x: number; y: number }, block: WaypointPlan["blockReason"]): string => {
  const spot = `(${target.x}, ${target.y})`;
  const tile = state.tiles.get(keyForTile(target.x, target.y));
  const holder = tile?.ownerId && tile.ownerId !== state.me ? tile.ownerId : undefined;
  if (!holder) return `Expansion to ${spot} is waiting: no way there yet.`;
  const name = isPlanetaryDefenseOwnerId(holder) ? PLANETARY_DEFENSE_DISPLAY_NAME : state.playerNames?.get(holder) ?? "Another House";
  const place = tile?.town?.name;
  return `Expansion to ${place ? `${place} ${spot}` : spot} is waiting: ${name} ${isPlanetaryDefenseOwnerId(holder) ? "hold" : "holds"} it${block === undefined || block === "NO_PATH" ? ", no way there yet" : ""}.`;
};

/**
 * What `topUpFromWaypoint` does with the head waypoint when its plan can't reach the target.
 *
 * TARGET_BARRIER only fires once a target is confirmed non-LAND (never guessed for still-unexplored targets):
 * cancel it, here and on the server.
 *
 * Any other reason (NO_PATH: the target is beyond your reach, or walled off) used to leave the waypoint at the head
 * with no message. Only the head runs, so every expansion queued behind it waited too: three queued expansions sat
 * still for six minutes with Dev 0/3 free (first-15 playtest round 2). The waypoint now records why, says so once,
 * and moves to the back so the others get their turn; it re-plans when it is next at the head.
 *
 * Always returns false (nothing was enqueued this tick), so the caller can return it as its own result.
 */
export const parkUnreachableWaypoint = (
  state: Pick<ClientState, "waypoint" | "tiles" | "me"> & Partial<Pick<ClientState, "playerNames">>,
  waypoint: ClientWaypoint,
  plan: WaypointPlan,
  pushFeed: WaypointPushFeed,
  sendGameMessage?: (payload: unknown) => boolean
): false => {
  const { target } = waypoint;
  if (plan.blockReason === "TARGET_BARRIER") {
    const terrain = state.tiles.get(keyForTile(target.x, target.y))?.terrain;
    pushFeed(waypointBarrierNotice(target, terrain !== undefined && isSeaTerrain(terrain)), "info", "warn");
    state.waypoint.shift();
    persistWaypointQueueForPlayer(state.me, state.waypoint);
    sendGameMessage?.(waypointCancelWirePayload(target));
    return false;
  }
  if (waypoint.blockedReason === undefined) {
    pushFeed(`${waitingReason(state, target, plan.blockReason)}${state.waypoint.length > 1 ? " The others go first." : ""}`, "info", "warn");
  }
  waypoint.blockedReason = plan.blockReason ?? "NO_PATH";
  waypoint.pausedForPrice = false; // no route left to approve
  if (state.waypoint[0] === waypoint && state.waypoint.length > 1) {
    delete waypoint.lastEnqueuedKey;
    waypoint.consecutiveRetries = 0;
    state.waypoint.push(state.waypoint.shift()!);
    persistWaypointQueueForPlayer(state.me, state.waypoint);
  }
  return false;
};
