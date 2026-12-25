import type { ClientState } from "../client-state/client-state.js";
import { noteWaypointAttackSent } from "../client-waypoint-attack-approval/client-waypoint-server-sync.js";
import { attackWireMessage } from "./client-attack-commit.js";

export type AttackSender = (fromX: number, fromY: number, toX: number, toY: number, commandId: string, clientSeq: number, commitManpower?: number) => void;

/** The one place an ATTACK leaves the client: the muster-transit deferred send. It carries the chosen effort (client-attack-commit.ts). */
export const createAttackSender = (
  state: ClientState,
  ws: { send: (data: string) => void },
  sendGameMessage: (payload: unknown) => boolean
): AttackSender => (fromX, fromY, toX, toY, commandId, clientSeq, commitManpower) => {
  ws.send(JSON.stringify(attackWireMessage(state, { fromX, fromY, toX, toY, commandId, clientSeq, commitManpower })));
  noteWaypointAttackSent(state, toX, toY, sendGameMessage);
};
