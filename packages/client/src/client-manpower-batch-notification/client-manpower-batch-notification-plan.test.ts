import { describe, expect, it } from "vitest";
import { MANPOWER_REFILL_WINDOW_MS, manpowerPerBatch, nextManpowerRefillAtMs } from "@border-empires/shared";
import { MANPOWER_BATCH_NOTIFICATION_MAX, planManpowerBatchNotifications, type ManpowerBatchSnapshot } from "./client-manpower-batch-notification-plan.js";

const NOW = 1_800_000_000_000;
const snapshot = (overrides: Partial<ManpowerBatchSnapshot> = {}): ManpowerBatchSnapshot => ({
  playerId: "player-1",
  manpower: 0,
  manpowerCap: 1_000,
  manpowerRegenPerMinute: 1, // 240 per 4h batch
  nextBatchAmount: undefined,
  ...overrides
});

describe("planManpowerBatchNotifications", () => {
  it("plans one notification per refill boundary until the pool is full", () => {
    const planned = planManpowerBatchNotifications(snapshot(), NOW);
    const first = nextManpowerRefillAtMs("player-1", NOW);
    expect(manpowerPerBatch(1)).toBe(240);
    expect(planned.map((item) => item.atMs)).toEqual([0, 1, 2, 3, 4].map((index) => first + index * MANPOWER_REFILL_WINDOW_MS));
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

  it("plans nothing when the pool is already full, regen is paused or the player is unknown", () => {
    expect(planManpowerBatchNotifications(snapshot({ manpower: 1_000 }), NOW)).toEqual([]);
    expect(planManpowerBatchNotifications(snapshot({ manpowerRegenPerMinute: 0 }), NOW)).toEqual([]);
    expect(planManpowerBatchNotifications(snapshot({ playerId: undefined }), NOW)).toEqual([]);
  });

  it("stops at a day of batches when the cap is far away", () => {
    const planned = planManpowerBatchNotifications(snapshot({ manpowerCap: 100_000 }), NOW);
    expect(planned).toHaveLength(MANPOWER_BATCH_NOTIFICATION_MAX);
    expect(new Set(planned.map((item) => item.id)).size).toBe(MANPOWER_BATCH_NOTIFICATION_MAX);
  });
});
