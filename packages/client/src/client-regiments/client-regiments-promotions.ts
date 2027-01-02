// Notices when one of your regiments reaches a new rank (shared regiments/regiment-tactics.ts), so the battle banner can
// say so. The wins arrive with the flag's tile a moment after the fight's result, so it compares the regiments you hold
// with the last look. Bounded: one entry per regiment you have (REGIMENT_PLAYER_MAX).
import { ordinal, regimentRank } from "@border-empires/shared";
import { watchWaitingArmies } from "../client-battle-banner/client-army-notice.js";
import { noteRankUp, syncBattleBanner } from "../client-battle-banner/client-battle-banner.js";
import type { ClientState } from "../client-state/client-state.js";
import { ownFlagRegiments } from "./client-regiments-on-flag.js";
import { clientRegiments } from "./client-regiments-state.js";

/** The map is walked for your flags, so not on every frame. */
const LOOK_EVERY_MS = 2_000;

let ranks: Map<string, number> | undefined;
let nextLookAt = 0;

export const watchRegimentPromotions = (state: Parameters<typeof ownFlagRegiments>[0], nowMs = Date.now()): void => {
  const store = clientRegiments();
  if (!store || nowMs < nextLookAt) return;
  nextLookAt = nowMs + LOOK_EVERY_MS;
  const seen = new Map<string, number>();
  for (const { id, no, wins } of [...store.regiments, ...ownFlagRegiments(state)]) {
    const rank = regimentRank(wins);
    seen.set(id, rank.wins);
    const before = ranks?.get(id);
    if (before !== undefined && rank.wins > before) noteRankUp(`${no ? `${ordinal(no)} Regiment` : "A regiment"} is now ${rank.name}`);
  }
  ranks = seen;
};

/**
 * Draws the battle banner, with any new rank on it. A warning card up in the same place goes first: "Battle joined" lay
 * over "Enemy muster flag near your border", which was never read (six-player playtest round 18, pt-oldphone).
 */
export const syncRegimentBanner = (state: Pick<ClientState, "me" | "tiles"> & Partial<Pick<ClientState, "captureAlert">>, doc: Document, canSee: boolean, nowMs: number): void => {
  if (clientRegiments() && nowMs >= nextLookAt) watchWaitingArmies(state);
  watchRegimentPromotions(state, nowMs);
  syncBattleBanner(doc, canSee && !(state.captureAlert && state.captureAlert.until > nowMs), nowMs);
};

/** Test seam. */
export const resetRegimentPromotions = (): void => {
  ranks = undefined;
  nextLookAt = 0;
};
