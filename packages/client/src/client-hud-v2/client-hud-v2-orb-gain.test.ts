import { describe, expect, it } from "vitest";
import type { MusterCaptureLabel } from "../client-muster-capture/client-muster-capture.js";
import { createOrbGainPulse, nextOrbPulse, ORB_GAIN_CHIP_ID, ORB_PULSE_CLEAR_MS, ORB_PULSE_FRESH_MS, ORB_WRAP_ID } from "./client-hud-v2-orb-gain.js";

const label = (id: number, delta: number, startedAt = 1_000): MusterCaptureLabel =>
  ({ id, x: 0, y: 0, text: `${delta} manpower`, color: "#fff", delta, startedAt });

const fakeDoc = () => {
  const classes = new Set<string>();
  const wrap = { offsetWidth: 0, classList: { add: (c: string) => classes.add(c), remove: (...cs: string[]) => cs.forEach((c) => classes.delete(c)) } };
  const chip = { textContent: "" };
  const doc = { getElementById: (id: string) => (id === ORB_WRAP_ID ? wrap : id === ORB_GAIN_CHIP_ID ? chip : null) } as unknown as Document;
  const timers: { run: () => void; ms: number }[] = [];
  const schedule = (run: () => void, ms: number): void => { timers.push({ run, ms }); };
  return { doc, classes, chip, timers, schedule };
};

describe("manpower orb gain pulse", () => {
  it("sums fresh labels newer than the last pulse", () => {
    expect(nextOrbPulse([label(1, 50), label(2, 30)], 0, 1_200)).toEqual({ id: 2, delta: 80 });
    expect(nextOrbPulse([label(1, 50), label(2, 30)], 1, 1_200)).toEqual({ id: 2, delta: 30 });
    expect(nextOrbPulse([label(1, 50)], 1, 1_200)).toBeUndefined();
  });

  it("skips stale labels but still advances past them", () => {
    expect(nextOrbPulse([label(1, 50)], 0, 1_000 + ORB_PULSE_FRESH_MS)).toEqual({ id: 1, delta: 0 });
  });

  it("pulses green with the gain once, then not again for the same label", () => {
    const { doc, classes, chip, schedule } = fakeDoc();
    const pulse = createOrbGainPulse(doc, schedule);
    pulse([label(1, 50)], 1_100);
    expect(chip.textContent).toBe("+50 MP");
    expect([...classes]).toEqual(["hud-v2-orb-pulse-gain"]);
    classes.clear();
    pulse([label(1, 50)], 1_200);
    expect(classes.size).toBe(0);
  });

  it("pulses red on a loss, replacing a gain pulse", () => {
    const { doc, classes, chip, schedule } = fakeDoc();
    const pulse = createOrbGainPulse(doc, schedule);
    pulse([label(1, 50)], 1_100);
    pulse([label(1, 50), label(2, -1_240)], 1_100);
    expect(chip.textContent).toBe("−1,240 MP");
    expect([...classes]).toEqual(["hud-v2-orb-pulse-loss"]);
  });

  it("does not net a gain and a loss together: the newest side wins", () => {
    expect(nextOrbPulse([label(1, 300), label(2, -300)], 0, 1_200)).toEqual({ id: 2, delta: -300 });
    expect(nextOrbPulse([label(1, -290), label(2, 300), label(3, 50)], 0, 1_200)).toEqual({ id: 3, delta: 350 });
  });

  // Regression: the class stayed on, so every time the orb came back from display:none (tile sheet, screens)
  // the swell and "+50 MP" chip replayed, long after the capture.
  it("drops the pulse class once the animation is over", () => {
    const { doc, classes, timers, schedule } = fakeDoc();
    const pulse = createOrbGainPulse(doc, schedule);
    pulse([label(1, 50)], 1_100);
    expect(timers.map((t) => t.ms)).toEqual([ORB_PULSE_CLEAR_MS]);
    timers[0]!.run();
    expect(classes.size).toBe(0);
  });

  it("keeps a newer pulse when an older pulse's clear timer fires", () => {
    const { doc, classes, timers, schedule } = fakeDoc();
    const pulse = createOrbGainPulse(doc, schedule);
    pulse([label(1, 50)], 1_100);
    pulse([label(1, 50), label(2, -40)], 1_100);
    timers[0]!.run();
    expect([...classes]).toEqual(["hud-v2-orb-pulse-loss"]);
    timers[1]!.run();
    expect(classes.size).toBe(0);
  });
});
