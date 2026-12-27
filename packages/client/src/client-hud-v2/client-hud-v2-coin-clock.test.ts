import { describe, expect, it } from "vitest";
import { coinReadyClock } from "./client-hud-v2-coin-clock.js";
import { coinShortText } from "./client-hud-v2-next-step.js";

// Local times throughout: the clock is the player's own.
const friday = new Date(2027, 0, 1, 14, 3).getTime();
/** Coin per minute that covers `short` in `hours`. */
const rate = (short: number, hours: number): number => short / (hours * 60);

describe("when the coin is there", () => {
  it("gives a weekday and time beside the gap and the rate", () => {
    expect(coinShortText(0, 40, rate(40, 40), friday)).toBe("Need 40 more Coin · +24.0/day · about Sun 06:00");
  });

  // Playtest Run 4: "ready in 34h 18m" sat unchanged ten minutes apart. The time must not move while coin accrues.
  it("stays the same as time passes and coin comes in", () => {
    const perMinute = rate(40, 40);
    for (const minutes of [0, 10, 50, 59, 600]) expect(coinReadyClock(minutes * perMinute, 40, perMinute, friday + minutes * 60_000)).toBe("about Sun 06:00");
  });

  it("gives the date when the weekday would be ambiguous", () => {
    expect(coinReadyClock(0, 10, rate(10, 5 * 24), friday)).toBe("about Wed 14:00");
    expect(coinReadyClock(0, 10, rate(10, 7 * 24), friday)).toBe("about Jan 8");
  });

  it("rounds a short wait up to ten minutes, never into the past", () => {
    expect(coinReadyClock(0, 10, rate(10, 0.1), friday)).toBe("about Fri 14:10");
    expect(coinReadyClock(0, 10, rate(10, 0.9), friday)).toBe("about Fri 15:00");
  });

  it("shows no time without income, or when it is too far off to mean anything", () => {
    for (const none of [0, -1, Number.NaN]) expect(coinReadyClock(0, 10, none, friday)).toBeUndefined();
    expect(coinReadyClock(10, 10, 1, friday)).toBeUndefined();
    expect(coinReadyClock(0, 10, rate(10, 5_000), friday)).toBeUndefined();
    expect(coinShortText(0, 138, 0, friday)).toBe("Need 138 more Coin · +0.0/day · feed a town for Coin");
  });
});
