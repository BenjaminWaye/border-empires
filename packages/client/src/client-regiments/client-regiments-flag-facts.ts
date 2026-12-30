// What the tracker's and the Manpower panel's flag rows add to the server's status: when a march arrives, whether the
// pool can pay for its way, and what hurt regiments are drawing from the pool to heal.
import type { MusterState } from "@border-empires/shared";
import { withMarchArrival, type MarchArrivalState } from "../client-march-arrival/client-march-arrival.js";
import type { ClientState } from "../client-state/client-state.js";
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";
import { healingNote } from "./client-regiments-flag-text.js";

type FactFlag = Parameters<typeof withMarchArrival>[1][number] & { regiments?: MusterState["regiments"]; inFlight?: boolean | undefined };

export const withFlagFacts = <T extends FactFlag>(
  state: MarchArrivalState & Partial<Pick<ClientState, "serverReach">>,
  flags: readonly T[],
  nowMs = Date.now()
): Array<T & { arrival?: string; healing?: string }> =>
  withMarchArrival(state, flags, nowMs).map((flag) => {
    if (!flagsFillFromRegimentsOnly()) return flag;
    const healing = healingNote({ regiments: flag.regiments, inFlight: flag.inFlight === true }, state.serverReach?.has(`${flag.x},${flag.y}`) === true, state.manpower);
    return healing ? { ...flag, healing } : flag;
  });
