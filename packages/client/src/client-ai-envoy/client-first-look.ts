// A new player's first look round. A rival's demand for all their coin was the first thing four of six players saw, before
// their own land (playtest 2026-12-31): the envoy card waits until their first drone has landed, or this long after landing.
import { NEWCOMER_PROTECTION_MS, newcomerProtectedUntil } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

export const FIRST_LOOK_MS = 3 * 60_000;

/** The newcomer protection on the player's own AFC ends a fixed time after they landed, so it says when that was. */
export const firstLookRound = (state: Pick<ClientState, "me" | "tiles" | "scoutDroneReport">, nowMs: number): boolean => {
  if (state.scoutDroneReport) return false;
  for (const tile of state.tiles.values()) {
    if (!tile.afc || tile.ownerId !== state.me) continue;
    const until = newcomerProtectedUntil(tile, nowMs);
    if (until !== undefined && nowMs - (until - NEWCOMER_PROTECTION_MS) < FIRST_LOOK_MS) return true;
  }
  return false;
};
