import { enqueueDiscoveryTip } from "../client-discovery-tips/client-discovery-tips.js";
import type { DiscoveryTipId } from "../client-discovery-tips/client-discovery-tips.js";
import { isMusterUnlocked, markMusterUnlocked } from "./client-muster-unlock-storage.js";
import { isDiscoveryTipSeen } from "../client-discovery-tips/client-discovery-tips-storage.js";

/** Whether the "First Contact" tip can still be queued: not waiting in the queue and not seen yet. */
export const firstContactTipPending = (authEmail: string | null | undefined, discoveryTipQueue: readonly DiscoveryTipId[] | undefined): boolean =>
  Boolean(discoveryTipQueue) && !discoveryTipQueue!.includes("ENEMY_EMPIRE") && !isDiscoveryTipSeen("ENEMY_EMPIRE", authEmail);

/**
 * Unlocks mustering (for the current season -- see client-muster-unlock-storage.ts)
 * the first time a newly-seen tile turns out to belong to anyone but the
 * player -- a rival empire or Insurgents, either is something worth
 * mustering against. Only a House is a "First Contact": Insurgent land got
 * that tip too, while Diplomacy said "Empires you've met · 0" and no envoy came
 * (first-15 r4, pt-warlord). Insurgents that unlock mustering get their own
 * tip (BARBARIAN), and First Contact waits for the first House, even after
 * mustering is unlocked. See client-muster-tile-actions.ts for where the
 * unlock flag is read. No-ops if the season id isn't known yet. Returns
 * whether the First Contact tip was queued.
 */
export const unlockMusterOnEnemyContact = (
  seenTile: { ownerId?: string; x: number; y: number } | undefined,
  me: string | undefined,
  authEmail: string | null | undefined,
  discoveryTipQueue: DiscoveryTipId[] | undefined,
  seasonId: string | undefined
): boolean => {
  if (!seenTile?.ownerId || seenTile.ownerId === me || !seasonId) return false;
  const wasUnlocked = isMusterUnlocked(authEmail, seasonId);
  if (!wasUnlocked) markMusterUnlocked(authEmail, seasonId);
  if (!discoveryTipQueue) return false;
  const at = { x: seenTile.x, y: seenTile.y };
  if (isInsurgentOwner(seenTile.ownerId)) {
    if (!wasUnlocked) enqueueDiscoveryTip(discoveryTipQueue, "BARBARIAN", authEmail, at);
    return false;
  }
  return firstContactTipPending(authEmail, discoveryTipQueue) && enqueueDiscoveryTip(discoveryTipQueue, "ENEMY_EMPIRE", authEmail, at);
};

const isInsurgentOwner = (ownerId: string): boolean => ownerId.startsWith("barbarian");
