import { describe, expect, it } from "vitest";
import { MANPOWER_REFILL_WINDOW_MS, manpowerPerBatch, nextManpowerRefillAtMs } from "@border-empires/shared";
import { MANPOWER_BATCH_NOTIFICATION_MAX, planManpowerBatchNotifications, type ManpowerBatchSnapshot } from "./client-manpower-batch-notification-plan.js";

const NOW = 1_800_000_000_000;
const FIRST = nextManpowerRefillAtMs("player-1", NOW);
const snapshot = (overrides: Partial<ManpowerBatchSnapshot> = {}): ManpowerBatchSnapshot => ({
  playerId: "player-1",
  manpower: 0,
  manpowerCap: 1_000,
  manpowerRegenPerMinute: 1, // 240 per 4h batch
  syncedAtMs: NOW,
  nextBatchAmount: undefined,
  queuedOrdersSpendBatches: false,
  ...overrides
});

describe("planManpowerBatchNotifications", () => {
  it("plans one notification per refill boundary until the pool is full", () => {
    const planned = planManpowerBatchNotifications(snapshot(), NOW);
    expect(manpowerPerBatch(1)).toBe(240);
    expect(planned.map((item) => item.atMs)).toEqual([0, 1, 2, 3, 4].map((index) => FIRST + index * MANPOWER_REFILL_WINDOW_MS));
    expect(planned.slice(0, 4).every((item) => item.title === "Manpower arrived")).toBe(true);
    expect(planned[0]?.body).toBe("A new batch of +240 Manpower has arrived.");
    // 4 x 240 = 960, so the fifth batch adds the last 40 and fills the pool.
    expect(planned[4]).toMatchObject({ title: "Manpower full", body: "+40 Manpower filled your pool. Come back and put it to work." });
  });

  it("uses the server's figure for the first batch", () => {
    const planned = planManpowerBatchNotifications(snapshot({ nextBatchAmount: 100 }), NOW);
    expect(planned[0]?.body).toBe("A new batch of +100 Manpower has arrived.");
    expect(planned[1]?.body).toBe("A new batch of +240 Manpower has arrived.");
  });

  it("plans nothing when the pool is already full, regen is paused, or the player or pool is unknown", () => {
    expect(planManpowerBatchNotifications(snapshot({ manpower: 1_000 }), NOW)).toEqual([]);
    expect(planManpowerBatchNotifications(snapshot({ manpower: 1_200 }), NOW)).toEqual([]);
    expect(planManpowerBatchNotifications(snapshot({ manpowerRegenPerMinute: 0 }), NOW)).toEqual([]);
    expect(planManpowerBatchNotifications(snapshot({ playerId: undefined }), NOW)).toEqual([]);
    expect(planManpowerBatchNotifications(snapshot({ syncedAtMs: undefined }), NOW)).toEqual([]);
  });

  it("stops at a day of batches when the cap is far away", () => {
    const planned = planManpowerBatchNotifications(snapshot({ manpowerCap: 100_000 }), NOW);
    expect(planned).toHaveLength(MANPOWER_BATCH_NOTIFICATION_MAX);
    expect(new Set(planned.map((item) => item.id)).size).toBe(MANPOWER_BATCH_NOTIFICATION_MAX);
  });

  it("counts refills that landed since the pool was last synced instead of announcing them again", () => {
    // The pool was 200/1000 a day ago; 4 batches have landed since (1160 capped at 1000), so nothing is left to announce.
    const dayAgo = NOW - 4 * MANPOWER_REFILL_WINDOW_MS;
    expect(planManpowerBatchNotifications(snapshot({ manpower: 200, syncedAtMs: dayAgo }), NOW)).toEqual([]);
    // Synced just before a refill that has now landed: that batch counts, the next one is the first announced.
    const planned = planManpowerBatchNotifications(snapshot({ syncedAtMs: FIRST - 1_000 }), FIRST + 1_000);
    expect(planned[0]).toMatchObject({ id: 7_100, atMs: FIRST + MANPOWER_REFILL_WINDOW_MS });
    expect(planned).toHaveLength(4);
    expect(planned[3]?.title).toBe("Manpower full");
  });

  it("never claims the pool filled while queued orders take the batches", () => {
    const planned = planManpowerBatchNotifications(snapshot({ manpower: 900, queuedOrdersSpendBatches: true }), NOW);
    expect(planned).toHaveLength(MANPOWER_BATCH_NOTIFICATION_MAX);
    expect(planned.every((item) => item.title === "Manpower arrived")).toBe(true);
    expect(planned[0]?.body).toBe("A new batch of +240 Manpower has arrived for your queued orders.");
  });
});
