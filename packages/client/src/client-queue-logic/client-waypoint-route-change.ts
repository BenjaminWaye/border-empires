// Why an Expand To costs more than agreed. "The way there is now 12 tiles and costs 640 manpower, not 225" gave no
// reason, so the player guessed and cancelled (fast playtest run 10, pt-oldphone). Read off the last route agreed:
// what stands on it now that didn't.
import { attackedOwnerName } from "../client-waypoint-attack-approval/client-waypoint-attack-approval.js";
import type { ClientState, ClientWaypoint } from "../client-state/client-state.js";

export type RouteChangeState = Pick<ClientState, "tiles" | "me" | "meName" | "playerNames" | "leaderboard">;

/** The reason as a clause ("House Ash holds land on the way"), or undefined when the agreed route itself is still open. */
export const routeChangeReason = (state: RouteChangeState, agreedSteps: ClientWaypoint["agreedSteps"]): string | undefined => {
  const first = agreedSteps?.[0];
  if (!agreedSteps || !first) return undefined;
  const at = (point: { x: number; y: number }) => state.tiles.get(`${point.x},${point.y}`);
  for (const step of agreedSteps) {
    const terrain = at(step.target)?.terrain;
    if (terrain === "SEA" || terrain === "COASTAL_SEA") return "there is sea on the way";
    if (terrain === "MOUNTAIN") return "there is a mountain on the way";
  }
  for (const step of agreedSteps) {
    const ownerId = at(step.target)?.ownerId;
    if (step.action === "EXPAND" && ownerId && ownerId !== state.me) {
      const name = attackedOwnerName(state, ownerId);
      return `${name} ${name === "Insurgents" ? "hold" : "holds"} land on the way`;
    }
  }
  const origin = at(first.origin);
  return origin && origin.ownerId !== state.me ? "you lost the land it started from" : undefined;
};
