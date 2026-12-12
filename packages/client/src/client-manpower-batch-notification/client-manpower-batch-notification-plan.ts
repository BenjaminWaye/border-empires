import { manpowerPerBatch, nextManpowerRefillAtMs } from "@border-empires/shared";

/**
 * Phone notifications for manpower refill batches (native app only). The refill
 * schedule is a pure function of the player id (shared/manpower-refill.ts), so
 * the app plans the notifications itself when it goes to the background: no
 * server push is involved. Each planned batch says what it adds; the batch that
 * reaches the cap says the pool is full, and nothing is planned after it.
 *
 * The plan starts from the moment the server last sent the pool, not from now:
 * if refills have landed since (the app resumed and went back to the background
 * before the reconnect delivered a fresh PLAYER_UPDATE), those batches are
 * counted into the pool and only the batches still to come are planned.
 */

/** Notification ids this feature owns. Ids are per app, so keep them clear of any other local notification. */
export const MANPOWER_BATCH_NOTIFICATION_BASE_ID = 7_100;
/** At most a day of batches (6 x 4h); the app replans each time it goes to the background. */
export const MANPOWER_BATCH_NOTIFICATION_MAX = 6;
export const MANPOWER_BATCH_NOTIFICATION_IDS: readonly number[] = Array.from(
  { length: MANPOWER_BATCH_NOTIFICATION_MAX },
  (_, index) => MANPOWER_BATCH_NOTIFICATION_BASE_ID + index
);
/** Refills that may have landed unseen before the plan starts (a stale pool); a full pool stops the walk well before. */
const MAX_PAST_BATCHES = 64;

export type ManpowerBatchSnapshot = {
  playerId: string | undefined;
  manpower: number;
  manpowerCap: number;
  manpowerRegenPerMinute: number;
  /** When the server last sent the pool; nothing is planned without it. */
  syncedAtMs: number | undefined;
  /** The server's figure for the first batch after syncedAtMs (freshNextBatchAmount at that time), if known. */
  nextBatchAmount: number | undefined;
  /**
   * The player has queued orders the server pays from refills while they are away (a garrison waiting
   * for manpower takes the next batch). The pool may then never fill, so no batch claims it did.
   */
  queuedOrdersSpendBatches: boolean;
};

export type PlannedManpowerNotification = { id: number; atMs: number; title: string; body: string };

const formatAmount = (value: number): string => Math.floor(value).toLocaleString("en-US");

const arrivedBody = (gain: number, queued: boolean): string =>
  queued
    ? `A new batch of +${formatAmount(gain)} Manpower has arrived for your queued orders.`
    : `A new batch of +${formatAmount(gain)} Manpower has arrived.`;

export const planManpowerBatchNotifications = (snapshot: ManpowerBatchSnapshot, nowMs: number): PlannedManpowerNotification[] => {
  const { playerId, manpowerCap, syncedAtMs, queuedOrdersSpendBatches: queued } = snapshot;
  if (!playerId || syncedAtMs === undefined || !(manpowerCap > 0)) return [];
  const perBatch = manpowerPerBatch(snapshot.manpowerRegenPerMinute);
  const planned: PlannedManpowerNotification[] = [];
  let pool = snapshot.manpower;
  let atMs = nextManpowerRefillAtMs(playerId, syncedAtMs);
  for (let walked = 0; walked < MAX_PAST_BATCHES + MANPOWER_BATCH_NOTIFICATION_MAX; walked += 1) {
    const amount = walked === 0 && snapshot.nextBatchAmount !== undefined ? snapshot.nextBatchAmount : perBatch;
    // Queued orders take the batch, so the pool is not a limit on what arrives.
    const gain = queued ? amount : Math.min(manpowerCap - pool, amount);
    // Below 1 the pool shows no change, so there is nothing to announce (full pool, paused regen).
    if (!(gain >= 1)) break;
    if (!queued) pool += gain;
    const full = !queued && pool >= manpowerCap;
    if (atMs > nowMs) {
      planned.push({
        id: MANPOWER_BATCH_NOTIFICATION_BASE_ID + planned.length,
        atMs,
        title: full ? "Manpower full" : "Manpower arrived",
        body: full ? `+${formatAmount(gain)} Manpower filled your pool. Come back and put it to work.` : arrivedBody(gain, queued)
      });
      if (planned.length >= MANPOWER_BATCH_NOTIFICATION_MAX) break;
    }
    if (full) break;
    atMs = nextManpowerRefillAtMs(playerId, atMs);
  }
  return planned;
};
