import { describe, expect, it, vi } from "vitest";

import { confirmWaypointReach, waypointEndsOutsideReach } from "./client-waypoint-reach-confirm.js";

const reachOf = (...keys: string[]) => (x: number, y: number): boolean => keys.includes(`${x},${y}`);

describe("waypointEndsOutsideReach", () => {
  it("is true for plain land outside reach", () => {
    expect(waypointEndsOutsideReach({ x: 9, y: 9 }, { }, reachOf("0,0"))).toBe(true);
    expect(waypointEndsOutsideReach({ x: 9, y: 9 }, undefined, reachOf("0,0"))).toBe(true);
  });

  it("is false inside reach", () => {
    expect(waypointEndsOutsideReach({ x: 9, y: 9 }, {}, reachOf("9,9"))).toBe(false);
  });

  it.each(["town", "dockId", "afc"])("is false for a %s, garrisoned without reach", (field) => {
    expect(waypointEndsOutsideReach({ x: 9, y: 9 }, { [field]: {} }, reachOf("0,0"))).toBe(false);
  });

  it.each(["fort", "observatory"])("is true for a %s: it makes no reach, so it can't be garrisoned there", (field) => {
    expect(waypointEndsOutsideReach({ x: 9, y: 9 }, { [field]: {} }, reachOf("0,0"))).toBe(true);
  });
});

describe("confirmWaypointReach", () => {
  it("asks first outside reach and proceeds only on confirm", () => {
    const proceed = vi.fn();
    const show = vi.fn().mockReturnValue(true);
    confirmWaypointReach(true, proceed, [], show);
    expect(proceed).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledWith(expect.objectContaining({
      title: "Ends outside your reach",
      subtitle: "Can't garrison it.",
      consequences: ["Lost if its supply route is cut.", "Relay Beacons extend your reach."],
      confirmLabel: "Expand anyway"
    }));
    show.mock.calls[0]![0].onConfirm();
    expect(proceed).toHaveBeenCalledOnce();
  });

  // Regression (playtest 2026-12-14): expanding into House Kettleford's reach only said "Ends outside your reach".
  it("names the rival whose reach the tile is in", () => {
    const show = vi.fn().mockReturnValue(true);
    confirmWaypointReach(true, vi.fn(), ["House Kettleford"], show);
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ title: "Inside House Kettleford Reach", subtitle: "Can't garrison it.", confirmLabel: "Expand anyway" }));
  });

  it("goes straight ahead in reach", () => {
    const proceed = vi.fn();
    const show = vi.fn();
    confirmWaypointReach(false, proceed, [], show);
    expect(show).not.toHaveBeenCalled();
    expect(proceed).toHaveBeenCalledOnce();
  });

  it("proceeds when no sheet can be shown", () => {
    const proceed = vi.fn();
    confirmWaypointReach(true, proceed, [], () => false);
    expect(proceed).toHaveBeenCalledOnce();
  });
});
