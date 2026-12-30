// Regression (fast playtest run 11, pt-explorer): a town just across a channel said "Need 10000 manpower" to a player who
// can hold 1,410, and nothing about the long way round it priced.
import { describe, expect, it } from "vitest";
import type { WaypointPlan } from "@border-empires/shared";
import { routeManpowerReason } from "./client-tile-action-neutral.js";

const plan = (tiles: number, totalManpower: number, viaDock = false) =>
  ({ steps: Array.from({ length: tiles }, () => ({ viaDock })), totalManpower }) as unknown as WaypointPlan;

describe("a route you can't pay for", () => {
  it("says how long the way is when it costs more than the pool can hold", () => {
    expect(routeManpowerReason(plan(87, 10_000), 1_410)).toBe("87 tiles by land · needs 10,000 manpower");
    expect(routeManpowerReason(plan(40, 2_000, true), 1_410)).toBe("40 tiles · needs 2,000 manpower");
  });

  it("keeps the plain need when the next refills cover it", () => {
    expect(routeManpowerReason(plan(12, 400), 1_410)).toBe("Need 400 manpower");
    expect(routeManpowerReason(plan(12, 400), 0)).toBe("Need 400 manpower");
  });
});
