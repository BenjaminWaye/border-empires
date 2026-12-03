// The relic card's garrison line. A captured relic lands as your FRONTIER and does nothing until it is
// garrisoned; the card only said "Garrison to activate", with no button and no word when the relic sat
// outside your reach (2026-12-02 playtest: the achiever's relic stayed dormant for two sessions). State is
// read from the live tiles when the card mounts and again on the press, never from the capture snapshot.
import { garrisonBlockedByReach } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { garrisonPlannedTileKeys } from "../client-town-growth/client-town-growth.js";
import { resolveMyReachCached, type ReachCacheState } from "../client-reach-authoritative/client-reach-authoritative.js";

type RelicGarrisonState = ReachCacheState &
  Pick<ClientState, "tiles" | "me" | "developmentQueue" | "settleProgressByTile" | "autoSettleTargets" | "selected" | "camX" | "camY" | "camSubX" | "camSubY">;

/** "ready": a Garrison could start now. "out_of_reach": yours, but the sim would refuse it OUT_OF_REACH. */
export type RelicGarrisonStatus = "ready" | "on_its_way" | "out_of_reach" | "garrisoned";

let installed: { state: RelicGarrisonState; garrisonSelected: () => void; requestViewRefresh: () => void } | undefined;

/** Post-bootstrap: the action flow's Garrison on the selected tile. */
export const installRelicCaptureGarrison = (state: RelicGarrisonState, garrisonSelected: () => void, requestViewRefresh: () => void): void => {
  installed = { state, garrisonSelected, requestViewRefresh };
};

/** Undefined when the tile isn't your relic any more, or nothing is installed (Storybook, early boot). */
export const relicCaptureGarrisonStatus = (x: number, y: number): RelicGarrisonStatus | undefined => {
  if (!installed) return undefined;
  const { state } = installed;
  const key = `${x},${y}`;
  const tile = state.tiles.get(key);
  if (!tile?.naturalWonder || !state.me || tile.ownerId !== state.me) return undefined;
  if (tile.ownershipState === "SETTLED") return "garrisoned";
  if (tile.ownershipState !== "FRONTIER") return undefined;
  if (tile.optimisticPending === "settle" || garrisonPlannedTileKeys(state).has(key)) return "on_its_way";
  return garrisonBlockedByReach(tile, resolveMyReachCached(state).has(key)) ? "out_of_reach" : "ready";
};

/** Centres on the relic, selects it and garrisons it, only if a Garrison could start now. Returns whether it was sent. */
export const garrisonCapturedRelic = (x: number, y: number): boolean => {
  if (!installed || relicCaptureGarrisonStatus(x, y) !== "ready") return false;
  const { state } = installed;
  state.camX = x; state.camY = y; state.camSubX = 0; state.camSubY = 0;
  state.selected = { x, y };
  installed.requestViewRefresh();
  installed.garrisonSelected();
  return true;
};

/** Test-only reset. */
export const resetRelicCaptureGarrisonForTest = (): void => {
  installed = undefined;
};
