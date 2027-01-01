// The map stays clear while the player's own fight is on it, and while its result is read: the guide's card, tip pins, the
// Integrity tip and a drone's report wait and come back by themselves. Six-player playtest 2026-12-31: pt-warlord's first
// capture happened under the guide's card, and a report and two tips lay over the camp pt-oldphone was taking.
import { fightResultShowing } from "../client-action-markers/client-action-markers.js";
import { ownMusterFlagKeys } from "../client-muster-flag-badge/client-muster-flag-badge.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import type { ClientState } from "../client-state/client-state.js";
import { ownFightUnderWay } from "./client-house-charges-bubble-cover.js";

/**
 * Between two fights of one march: the guide's card came back over the town under attack, and said to swear fealty
 * (six-player playtest 2027-01-01, pt-predator).
 */
const ownArmyRegroups = (state: Partial<Pick<ClientState, "tiles" | "me">> | undefined, nowMs: number): boolean => {
  if (!state?.tiles || !flagsFillFromRegimentsOnly()) return false;
  return ownMusterFlagKeys({ tiles: state.tiles, me: state.me ?? "" }, nowMs).some((key) => {
    const muster = state.tiles?.get(key)?.muster;
    return muster?.mode === "MARCH" && (muster.regroupUntil ?? 0) > nowMs;
  });
};

type WatchedState = Partial<Pick<ClientState, "outgoingMusterAttacksByTile" | "tiles" | "me" | "musterMarchTargeting" | "marchOriginPicking" | "pendingArrowGestureConfirm">>;

/**
 * Picking where the army goes, or reading its march card: a tip lay over the targets, which lay over the guide's card, and
 * the first tap on the camp was lost (six-player playtest round 18, pt-oldphone, pt-warlord, pt-predator).
 */
const orderingArmy = (state: WatchedState | undefined): boolean =>
  Boolean(state?.musterMarchTargeting?.active || state?.marchOriginPicking?.active || state?.pendingArrowGestureConfirm);

export const watchingOwnFight = (state: WatchedState | undefined, nowMs = Date.now()): boolean =>
  orderingArmy(state) || (state?.outgoingMusterAttacksByTile !== undefined && ownFightUnderWay({ outgoingMusterAttacksByTile: state.outgoingMusterAttacksByTile }, nowMs)) || fightResultShowing(nowMs) || ownArmyRegroups(state, nowMs);
