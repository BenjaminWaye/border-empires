// The map stays clear while the player's own fight is on it, and while its result is read: the guide's card, tip pins, the
// Integrity tip and a drone's report wait and come back by themselves. Six-player playtest 2026-12-31: pt-warlord's first
// capture happened under the guide's card, and a report and two tips lay over the camp pt-oldphone was taking.
import { fightResultShowing } from "../client-action-markers/client-action-markers.js";
import type { ClientState } from "../client-state/client-state.js";
import { ownFightUnderWay } from "./client-house-charges-bubble-cover.js";

export const watchingOwnFight = (state: Partial<Pick<ClientState, "outgoingMusterAttacksByTile">> | undefined, nowMs = Date.now()): boolean =>
  (state?.outgoingMusterAttacksByTile !== undefined && ownFightUnderWay({ outgoingMusterAttacksByTile: state.outgoingMusterAttacksByTile }, nowMs)) || fightResultShowing(nowMs);
