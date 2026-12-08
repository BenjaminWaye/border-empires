// The pending muster attacks' heartbeat step (client-queue-logic.ts processPendingMusterAttacks), then the
// orders a Launch Attack picked for the flag it raised, once that flag's attacks are out
// (client-launch-flag-orders.ts). Its own module so client-action-flow.ts, past the line cap, only
// changes an import, and so client-launch-flag-orders.ts does not import the queue logic back.
import { processPendingMusterAttacks } from "../client-queue-logic/client-queue-logic.js";
import { flushLaunchFlagOrders } from "./client-launch-flag-orders.js";

export const processPendingMusterAttacksWithFlagOrders: typeof processPendingMusterAttacks = (state, deps) => {
  processPendingMusterAttacks(state, deps);
  if (state.launchFlagOrders.size > 0 && deps.sendGameMessage) flushLaunchFlagOrders(state, { sendGameMessage: deps.sendGameMessage, pushFeed: deps.pushFeed });
};
