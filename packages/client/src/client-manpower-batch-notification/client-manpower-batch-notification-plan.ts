import { MANPOWER_REFILL_WINDOW_MS, manpowerPerBatch, nextManpowerRefillAtMs } from "@border-empires/shared";

/**
 * Phone notifications for manpower refill batches (native app only). The refill
 * schedule is a pure function of the player id (shared/manpower-refill.ts), so
 * the app plans the notifications itself when it goes to the background: no
 * server push is involved. Each planned batch says what it adds; the batch that
 * reaches the cap says the pool is full, and nothing is planned after it.
 */

/** Notification ids this feature owns. Ids are per app, so keep them clear of any other local notification. */
export const MANPOWER_BATCH_NOTIFICATION_BASE_ID = 7_100;
/** At most a day of batches (6 x 4h); the app replans each time it goes to the background. */
export const MANPOWER_BATCH_NOTIFICATION_MAX = 6;
export const MANPOWER_BATCH_NOTIFICATION_IDS: readonly number[] = Array.from(
  { length: MANPOWER_BATCH_NOTIFICATION_MAX },
  (_, index) => MANPOWER_BATCH_NOTIFICATION_BASE_ID + index
);

export type ManpowerBatchSnapshot = {
  playerId: string | undefined;
  manpower: number;
  manpowerCap: number;
  manpowerRegenPerMinute: number;
  /** The server's figure for the next batch (freshNextBatchAmount), if it is still current. */
  nextBatchAmount: number | undefined;
};

export type PlannedManpowerNotification = { id: number; atMs: number; title: string; body: string };

const formatAmount = (value: number): string => Math.floor(value).toLocaleString("en-US");

export const planManpowerBatchNotifications = (snapshot: ManpowerBatchSnapshot, nowMs: number): PlannedManpowerNotification[] => {
  const { playerId, manpowerCap, manpowerRegenPerMinute } = snapshot;
  if (!playerId || !(manpowerCap > 0)) return [];
  const perBatch = manpowerPerBatch(manpowerRegenPerMinute);
  const firstAtMs = nextManpowerRefillAtMs(playerId, nowMs);
  const planned: PlannedManpowerNotification[] = [];
  let pool = snapshot.manpower;
  for (let index = 0; index < MANPOWER_BATCH_NOTIFICATION_MAX; index += 1) {
    const amount = index === 0 && snapshot.nextBatchAmount !== undefined ? snapshot.nextBatchAmount : perBatch;
    const gain = Math.min(manpowerCap - pool, amount);
    // Below 1 the pool shows no change, so there is nothing to announce (full pool, paused regen).
    if (!(gain >= 1)) break;
    pool += gain;
    const full = pool >= manpowerCap;
    planned.push({
      id: MANPOWER_BATCH_NOTIFICATION_BASE_ID + index,
      atMs: firstAtMs + index * MANPOWER_REFILL_WINDOW_MS,
      title: full ? "Manpower full" : "Manpower arrived",
      body: full
        ? `+${formatAmount(gain)} Manpower filled your pool. Come back and put it to work.`
        : `A new batch of +${formatAmount(gain)} Manpower has arrived.`
    });
    if (full) break;
  }
  return planned;
};
