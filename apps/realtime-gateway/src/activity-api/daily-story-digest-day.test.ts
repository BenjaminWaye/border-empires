import { describe, expect, it } from "vitest";

import { lastDigestDay, latestDigestBoundary } from "./daily-story-digest-day.js";

const at = (iso: string): number => Date.parse(iso);

describe("latestDigestBoundary", () => {
  it("is today's 07:00 Stockholm once it has passed, else yesterday's", () => {
    // Winter: 07:00 CET is 06:00 UTC.
    expect(latestDigestBoundary(at("2026-12-21T06:00:05.250Z"))).toBe(at("2026-12-21T06:00:00Z"));
    expect(latestDigestBoundary(at("2026-12-21T06:00:00Z"))).toBe(at("2026-12-21T06:00:00Z"));
    expect(latestDigestBoundary(at("2026-12-21T05:59:59.999Z"))).toBe(at("2026-12-20T06:00:00Z"));
  });

  it("lands on 07:00 wall time when a DST change falls in between", () => {
    // 05:00 CEST on the spring-forward day, after the 02:00 -> 03:00 jump.
    expect(latestDigestBoundary(at("2026-03-29T03:00:00Z"))).toBe(at("2026-03-28T06:00:00Z"));
    // 05:00 CET on the fall-back day, after the 03:00 -> 02:00 repeat.
    expect(latestDigestBoundary(at("2026-10-25T04:00:00Z"))).toBe(at("2026-10-24T05:00:00Z"));
  });
});

describe("lastDigestDay", () => {
  it("is the day between the last two 07:00 posts", () => {
    expect(lastDigestDay(at("2026-12-21T06:00:05Z"))).toEqual({ start: at("2026-12-20T06:00:00Z"), end: at("2026-12-21T06:00:00Z") });
  });

  // A rolling 24h window misses an hour of the 25h autumn day and repeats an
  // hour across the 23h spring day; the aligned day does neither.
  it("is 25h long across the autumn change and 23h across the spring one", () => {
    const autumn = lastDigestDay(at("2026-10-25T06:00:05Z"));
    expect(autumn).toEqual({ start: at("2026-10-24T05:00:00Z"), end: at("2026-10-25T06:00:00Z") });
    const spring = lastDigestDay(at("2026-03-29T05:00:05Z"));
    expect(spring).toEqual({ start: at("2026-03-28T06:00:00Z"), end: at("2026-03-29T05:00:00Z") });
    // Consecutive days tile with no gap or overlap.
    expect(lastDigestDay(at("2026-10-26T06:00:05Z")).start).toBe(autumn.end);
    expect(lastDigestDay(at("2026-03-30T05:00:05Z")).start).toBe(spring.end);
  });
});
