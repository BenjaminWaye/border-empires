import { describe, expect, it } from "vitest";
import { SIEGE_AIM_DURATION_MS } from "../client-battle-overlay/client-siege-bombardment.js";
import {
  BATTERY_SLIDE_TILES,
  recoilKick,
  SIEGE_FIRE_TIMING,
  siegeBatteryFirePose,
  siegeFireElapsedSec,
  siegeTowerFirePose,
  type SiegeFireSource
} from "./siege-fire-curves.js";
import { siegeFire2DPose } from "./siege-fire-2d.js";

const sample = (from: number, to: number, step: number, f: (t: number) => number): number[] => {
  const out: number[] = [];
  for (let t = from; t <= to + 1e-9; t += step) out.push(f(t));
  return out;
};

describe("recoilKick", () => {
  it("is zero before the shot, peaks at full kick, overshoots once and returns to exactly zero", () => {
    expect(recoilKick(-0.1)).toBe(0);
    expect(recoilKick(0)).toBe(0);
    expect(recoilKick(0.05)).toBeCloseTo(1, 5);
    const values = sample(0, 0.7, 0.005, recoilKick);
    expect(Math.max(...values)).toBeCloseTo(1, 2);
    const overshoot = Math.min(...values);
    expect(overshoot).toBeLessThan(-0.03);
    expect(overshoot).toBeGreaterThan(-0.2);
    expect(recoilKick(0.55)).toBe(0);
    expect(recoilKick(0.6)).toBe(0);
    // After the snap back the return is smooth: no 5 ms step moves more than a few percent.
    for (let i = 12; i < values.length; i++) expect(Math.abs(values[i]! - values[i - 1]!)).toBeLessThan(0.05);
  });
});

describe("siegeBatteryFirePose", () => {
  const { fireAtSec, endSec } = SIEGE_FIRE_TIMING.SIEGE_BATTERY;
  it("holds still while aiming, kicks at the shot and is gone by the end of the window", () => {
    expect(siegeBatteryFirePose(0.05)).toEqual({ slide: 0, pitchKick: 0 });
    expect(siegeBatteryFirePose(fireAtSec + 0.05)!.slide).toBeCloseTo(BATTERY_SLIDE_TILES, 5);
    expect(siegeBatteryFirePose(fireAtSec + 0.05)!.pitchKick).toBeGreaterThan(0);
    expect(siegeBatteryFirePose(endSec)).toBeUndefined();
    expect(siegeBatteryFirePose(-0.01)).toBeUndefined();
  });
});

describe.each(["SIEGE_TOWER", "DREAD_TOWER"] as const)("siegeTowerFirePose(%s)", tier => {
  const { chargeSec, fireAtSec, endSec } = SIEGE_FIRE_TIMING[tier];
  it("charges up to the shot, flares after it and settles to nothing", () => {
    const before = siegeTowerFirePose(tier, fireAtSec - chargeSec - 0.01)!;
    expect(before.charge).toBe(0);
    expect(before.flare).toBe(0);
    expect(before.kick).toBe(0);
    const mid = siegeTowerFirePose(tier, fireAtSec - chargeSec / 2)!;
    const late = siegeTowerFirePose(tier, fireAtSec - 0.01)!;
    expect(mid.charge).toBeGreaterThan(0);
    expect(late.charge).toBeGreaterThan(mid.charge);
    expect(late.flare).toBe(0);
    const shot = siegeTowerFirePose(tier, fireAtSec + 0.04)!;
    expect(shot.flare).toBeCloseTo(1, 5);
    expect(shot.kick).toBeGreaterThan(0.9);
    const settled = siegeTowerFirePose(tier, endSec - 0.001)!;
    expect(settled.charge).toBe(0);
    expect(settled.flare).toBe(0);
    expect(settled.kick).toBe(0);
    expect(siegeTowerFirePose(tier, endSec)).toBeUndefined();
  });

  it("spins the rings up through the charge and ends on whole extra turns", () => {
    const at = (t: number): number => siegeTowerFirePose(tier, t)!.ringSpin;
    const step = 0.02;
    const speedDuringCharge = (at(fireAtSec - 0.1) - at(fireAtSec - 0.1 - step)) / step;
    const speedAtShot = (at(fireAtSec + step) - at(fireAtSec)) / step;
    const speedLate = (at(endSec - 0.01) - at(endSec - 0.01 - step)) / step;
    expect(speedAtShot).toBeGreaterThan(speedDuringCharge);
    expect(speedLate).toBeLessThan(speedAtShot / 4);
    const turns = at(endSec - 1e-6) / (2 * Math.PI);
    expect(turns).toBeCloseTo(Math.round(turns), 3);
  });

  it("finishes inside the aim override's lifetime", () => {
    expect(endSec * 1000).toBeLessThanOrEqual(SIEGE_AIM_DURATION_MS);
  });
});

describe("siegeFireElapsedSec", () => {
  const source = (expiresAt: number): SiegeFireSource => ({
    state: { siegeAimOverrides: new Map([["4,7", { expiresAt }]]) },
    keyFor: (x, y) => `${x},${y}`
  });

  it("derives the firing moment from the aim override", () => {
    const firedAt = 10_000;
    expect(siegeFireElapsedSec(source(firedAt + SIEGE_AIM_DURATION_MS), 4, 7, firedAt + 250)).toBeCloseTo(0.25, 6);
  });

  it("yields no animation for an expired override, another tile or no source", () => {
    expect(siegeFireElapsedSec(source(5_000), 4, 7, 5_000)).toBeUndefined();
    expect(siegeFireElapsedSec(source(5_000), 4, 7, 9_000)).toBeUndefined();
    expect(siegeFireElapsedSec(source(9_000), 5, 7, 8_000)).toBeUndefined();
    expect(siegeFireElapsedSec(undefined, 4, 7, 8_000)).toBeUndefined();
  });
});

describe("siegeFire2DPose", () => {
  it("kicks the battery sprite away from its facing and flashes it at the shot", () => {
    const fire = SIEGE_FIRE_TIMING.SIEGE_BATTERY.fireAtSec + 0.05;
    // Facing south (+y on screen): the kick goes up the screen.
    const pose = siegeFire2DPose("SIEGE_BATTERY", fire, 0, 64)!;
    expect(pose.dy).toBeLessThan(-4);
    expect(Math.abs(pose.dx)).toBeLessThan(1e-9);
    expect(pose.flash).toBeGreaterThan(0.5);
    expect(siegeFire2DPose("SIEGE_BATTERY", 0.05, 0, 64)).toEqual({ dx: -0, dy: -0, flash: 0 });
    expect(siegeFire2DPose("SIEGE_BATTERY", 5, 0, 64)).toBeUndefined();
  });

  it("brightens a tower as it charges and flares at the shot", () => {
    const { chargeSec, fireAtSec } = SIEGE_FIRE_TIMING.DREAD_TOWER;
    const charging = siegeFire2DPose("DREAD_TOWER", fireAtSec - chargeSec * 0.2, 0, 64)!;
    const shot = siegeFire2DPose("DREAD_TOWER", fireAtSec + 0.04, 0, 64)!;
    expect(shot.flash).toBeGreaterThan(charging.flash);
    expect(shot.dy).toBeLessThan(0);
  });
});
