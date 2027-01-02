import { MANPOWER_REFILL_WINDOW_MS, nextManpowerRefillAtMs } from "@border-empires/shared";
import { describe, expect, it } from "vitest";
import { marchManpowerWaitMs } from "./client-march-manpower-wait.js";

const NOW = 1_798_740_000_000;
const untilNext = nextManpowerRefillAtMs("me", NOW) - NOW;
// 326 a refill, as Jay's panel said, but only 23 in the next one: he had sat at a full pool.
const pool = { me: "me", manpower: 30, manpowerRegenPerMinute: 326 / 240, nextManpowerBatchAmount: 23, nextManpowerBatchAmountAt: NOW };

// Six-player playtest 2026-12-31, pt-predator: "~3 min or more" for a march that had hours to wait.
describe("a march's wait for manpower", () => {
  it("is nothing while the pool pays", () => expect(marchManpowerWaitMs(pool, 30, NOW)).toBe(0));

  it("ends at the next refill when that is enough", () => expect(marchManpowerWaitMs(pool, 50, NOW)).toBe(untilNext));

  it("counts the refills after a small one", () => expect(marchManpowerWaitMs(pool, 300, NOW)).toBe(untilNext + MANPOWER_REFILL_WINDOW_MS));

  it("is unknown before the refills are, or while they are paused", () => {
    expect(marchManpowerWaitMs({ me: "me", manpower: 30 }, 300, NOW)).toBeUndefined();
    expect(marchManpowerWaitMs({ ...pool, manpowerRegenPerMinute: 0, nextManpowerBatchAmount: 0 }, 300, NOW)).toBeUndefined();
  });
});
