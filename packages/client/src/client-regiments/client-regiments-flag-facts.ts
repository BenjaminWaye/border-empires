// What the tracker's and the Manpower panel's flag rows add to the server's status: when a march arrives, whether the
// pool can pay for its way, and what hurt regiments are drawing from the pool to heal.
import type { MusterState } from "@border-empires/shared";
import { withMarchArrival, type MarchArrivalState } from "../client-march-arrival/client-march-arrival.js";
import type { ClientState } from "../client-state/client-state.js";
import { marchTargetsCached } from "../client-march-targets/client-march-targets.js";
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";
import { nearestRivalText } from "./client-regiments-rival.js";
import { flagOrderName } from "../client-muster-orders/client-muster-order-name.js";
import { healingNote } from "./client-regiments-flag-text.js";

type FactFlag = Parameters<typeof withMarchArrival>[1][number] & { mode: MusterState["mode"]; regiments?: MusterState["regiments"]; inFlight?: boolean | undefined; awaitingOrders?: unknown; focus?: MusterState["focus"] };

export const withFlagFacts = <T extends FactFlag>(
  state: MarchArrivalState & Partial<Pick<ClientState, "serverReach" | "playerNames" | "allies" | "activeTruces" | "tilesRevision" | "launchFlagOrders">>,
  flags: readonly T[],
  nowMs = Date.now()
): Array<T & { arrival?: string; healing?: string; noTargets?: true; rival?: string; order: string }> => {
  const idle = (flag: FactFlag): boolean => Boolean(flag.awaitingOrders) && Boolean(flag.regiments?.length) && !flag.inFlight;
  // Only a lone idle army is sent to its targets (trackerNeeds), and each flag's look is a search over the map.
  const oneIdle = flags.filter(idle).length === 1;
  return withMarchArrival(state, flags, nowMs).map((fact) => {
    const flag = { ...fact, order: flagOrderName(state, { x: fact.x, y: fact.y, muster: { mode: fact.mode, focus: fact.focus } }) };
    if (!flagsFillFromRegimentsOnly()) return flag;
    const healing = healingNote({ regiments: flag.regiments, inFlight: flag.inFlight === true }, state.serverReach?.has(`${flag.x},${flag.y}`), state.manpower);
    // "Pick the next target" stood there all day with nothing to pick (six-player playtest 2027-01-04, pt-oldphone).
    const noTargets = oneIdle && idle(flag) && state.playerNames !== undefined && marchTargetsCached({ ...state, playerNames: state.playerNames }, flag, nowMs).length === 0;
    const rival = noTargets ? nearestRivalText(state) : "";
    return { ...flag, ...(healing ? { healing } : {}), ...(noTargets ? { noTargets: true as const } : {}), ...(rival ? { rival } : {}) };
  });
};
