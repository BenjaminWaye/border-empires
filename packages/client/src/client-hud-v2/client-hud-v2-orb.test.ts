import { describe, expect, it } from "vitest";
import { MANPOWER_REFILL_WINDOW_MS, lastManpowerRefillAtMs, nextManpowerRefillAtMs } from "@border-empires/shared";
import { formatReserveShort, orbHtml, orbArcPath, orbInputForState, type OrbState } from "./client-hud-v2-orb.js";

const MIN = 60_000;
const base = { manpower: 1975, manpowerCap: 5622, nextRefillAt: 45 * MIN, nowMs: 0 };

describe("manpower orb next batch", () => {
  it("shows how much the next batch brings, clamped to the room under the cap", () => {
    expect(orbHtml({ ...base, nextBatchAmount: 1200 })).toContain(">+1,200 in 45m<");
    expect(orbHtml({ ...base, manpower: 5000, nextBatchAmount: 1200 })).toContain(">+622 in 45m<");
    expect(orbHtml({ ...base, nextBatchAmount: 1200.9 })).toContain(">+1,200 in 45m<");
    expect(orbHtml({ ...base, nextBatchAmount: -50 })).toContain(">next batch 45m<");
    expect(orbHtml({ ...base, manpower: 6000, nextBatchAmount: 1200 })).not.toMatch(/>\+[\d,]+ in /);
  });

  // Playtest 2026-11-18: over the cap the orb's refill line vanished, with no countdown and no reason why.
  it("says why there is no countdown at or over the cap", () => {
    expect(orbHtml({ ...base, manpower: 6000, nextBatchAmount: 1200 })).toContain('<span class="hud-v2-orb-refill hud-v2-orb-refill-state">+378 bonus</span>');
    expect(orbHtml({ ...base, manpower: 6000 })).toContain("378 bonus above capacity: refill resumes below 5,622");
    expect(orbHtml({ ...base, manpower: 5622 })).toContain('<span class="hud-v2-orb-refill hud-v2-orb-refill-state">full</span>');
    // A countdown is not a state line, so phones keep hiding it.
    expect(orbHtml({ ...base, nextBatchAmount: 1200 })).not.toContain("hud-v2-orb-refill-state");
  });

  // UI review 2026-11-28: "+2,637 reserve" (the landing reserve) ran past the 84px phone orb's rim.
  it("shortens a four-digit reserve so it fits inside the orb, keeping the exact amount for screen readers", () => {
    const html = orbHtml({ ...base, manpower: base.manpowerCap + 2637 });
    expect(html).toContain('<span class="hud-v2-orb-refill hud-v2-orb-refill-state">+2.6k bonus</span>');
    expect(html).toContain("2,637 bonus above capacity");
  });

  it("rounds the short reserve down, never up", () => {
    expect(formatReserveShort(870)).toBe("870");
    expect(formatReserveShort(1_960)).toBe("1.9k");
    expect(formatReserveShort(2_000)).toBe("2k");
    expect(formatReserveShort(9_960)).toBe("9.9k");
    expect(formatReserveShort(12_637)).toBe("12k");
  });

  // First-15 playtest 2026-11-28: "870 over cap" read like a penalty for the landing reserve the game had just paid.
  it("names manpower above capacity a reserve, never over cap, and explains it on first tap", () => {
    const over = orbHtml({ ...base, manpower: 6000 });
    expect(over).not.toMatch(/over cap/i);
    expect(over).toContain('data-hud-explain="reserve"');
    expect(orbHtml(base)).toContain('data-hud-explain="manpower"');
  });

  it("formats the tooltip like the visible text", () => {
    expect(orbHtml({ ...base, nextBatchAmount: 1200 })).toContain('title="Manpower 1975 of 5622, next batch +1,200 in 45m. Expand, garrison, build, attack');
    expect(orbHtml({ ...base })).toContain('title="Manpower 1975 of 5622, next batch in 45m. ');
  });

  it("says paused when regen is zero and no batch is coming, instead of counting down to nothing", () => {
    expect(orbHtml({ ...base, nextBatchAmount: 0, regenPerMinute: 0 })).toContain(">paused<");
    expect(orbHtml({ ...base, nextBatchAmount: 300, regenPerMinute: 0 })).toContain(">+300 in 45m<");
  });
});

describe("orbInputForState", () => {
  const me = "player-1";
  const windowStart = lastManpowerRefillAtMs(me, 10 * MANPOWER_REFILL_WINDOW_MS);
  const state = (receivedAt: number | undefined): OrbState => ({
    me, manpower: 1975, manpowerCap: 5622, manpowerRegenPerMinute: 5, nextManpowerBatchAmount: 1200, nextManpowerBatchAmountAt: receivedAt
  });

  // Regression: renderFast passed no batch amount, so the orb only ever said "refill 45m".
  it("wires the server's batch amount and the local countdown into the orb", () => {
    const nowMs = windowStart + 10 * MIN;
    const input = orbInputForState(state(windowStart + MIN), nowMs, "#3f7fd0");
    expect(input).toMatchObject({ nextBatchAmount: 1200, regenPerMinute: 5, nextRefillAt: nextManpowerRefillAtMs(me, nowMs), color: "#3f7fd0" });
    expect(orbHtml(input)).toContain(">+1,200 in ");
  });

  it("drops the amount once the refill it described has passed", () => {
    const nowMs = windowStart + MANPOWER_REFILL_WINDOW_MS + MIN;
    expect(orbInputForState(state(windowStart + MIN), nowMs, undefined).nextBatchAmount).toBeUndefined();
    expect(orbInputForState(state(undefined), nowMs, undefined).nextBatchAmount).toBeUndefined();
  });
});

describe("manpower meter", () => {
  const share = (html: string, cls: string): string | undefined => new RegExp(`${cls}"[^>]* d="([^"]+)"`).exec(html)?.[1];

  it("fills the ring by the pool's share of capacity, with a fainter stretch for the next batch", () => {
    const html = orbHtml({ ...base, manpower: 40, manpowerCap: 100, nextBatchAmount: 20 });
    expect(share(html, "hud-v2-orb-meter-now")).toBe(orbArcPath(77, 0.4));
    expect(share(html, "hud-v2-orb-meter-next")).toBe(orbArcPath(77, 0.6));
    expect(html).toContain(">40</span>");
    expect(html).toContain(">/100</span>");
  });

  it("is full at capacity and above, with no batch to come", () => {
    for (const manpower of [100, 2720]) {
      const html = orbHtml({ ...base, manpower, manpowerCap: 100, nextBatchAmount: 20 });
      expect(share(html, "hud-v2-orb-meter-now")).toBe(orbArcPath(77, 1));
      expect(html).not.toContain("hud-v2-orb-meter-next");
    }
  });

  it("is empty with nothing left, and full of carried manpower even with no capacity", () => {
    expect(orbHtml({ ...base, manpower: 0, manpowerCap: 100 })).not.toContain("hud-v2-orb-meter-now");
    expect(orbHtml({ ...base, manpower: 0, manpowerCap: 0 })).toContain("hud-v2-orb-empty");
    expect(orbHtml({ ...base, manpower: 25, manpowerCap: 0 })).not.toContain("hud-v2-orb-empty");
  });
});

// Owner request 2026-11-27: a pool fell from 634 to 78 in about 8 minutes, mostly into muster flags
// quietly refilling, and the orb showed nothing.
describe("manpower orb flag drain", () => {
  const state: OrbState = { me: "", manpower: 634, manpowerCap: 1500, manpowerRegenPerMinute: 1, nextManpowerBatchAmount: undefined, nextManpowerBatchAmountAt: undefined };

  it("shows the pool draining into flags and an arc for what they hold", () => {
    const flags = [
      { amount: 40, cap: 150, refillPerMin: 60 },
      { amount: 100, cap: 150, refillPerMin: 60 },
      { amount: 150, cap: 150, refillPerMin: 0 }
    ];
    const input = orbInputForState(state, 0, undefined, flags);
    expect(input).toMatchObject({ flagDrainPerMin: 120, flagStaged: 290 });
    const html = orbHtml(input);
    expect(html).toContain('<span class="hud-v2-orb-drain">−120/min → flags</span>');
    expect(html).toContain("hud-v2-orb-flag-arc hud-v2-orb-flag-arc-draining");
    expect(html).toContain("−120/min to flags");
    expect(html).toContain('data-hud-v2-open="manpower"');
  });

  it("keeps the arc but drops the drain line once every flag is full", () => {
    const html = orbHtml(orbInputForState(state, 0, undefined, [{ amount: 150, cap: 150, refillPerMin: 0 }]));
    expect(html).not.toContain("hud-v2-orb-drain");
    expect(html).toContain('class="hud-v2-orb-flag-arc"');
    expect(html).toContain("150 in flags");
  });

  it("draws nothing extra with no flags", () => {
    const html = orbHtml(orbInputForState(state, 0, undefined));
    expect(html).not.toContain("hud-v2-orb-flag-arc");
    expect(html).not.toContain("hud-v2-orb-drain");
  });
});
