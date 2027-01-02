import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { advanceEffortPresetNote, describeAdvanceEffort } from "../client-muster-advance-effort/client-muster-advance-effort.js";
import { trackerHtml, trackerNeeds, type TrackerInput } from "../client-hud-v2/client-hud-v2-tracker.js";
import { musterStatusText } from "../client-side-panel-html/client-side-panel-html.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

// Owner 2026-12-23: with regiments on, a flag's effort is 2, 3 or 4 regiments per defender, and a flag that waits
// says why -- the tile and roughly how many regiments it needs, never the defender's exact count.
const regimentsOn = (): void => {
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [] }, 1_000);
};

const waitingFlag = {
  x: 5, y: 5, amount: 350, mode: "ADVANCE" as const, nextActionAt: 10_000, insufficientManpower: true,
  regimentWait: { x: 6, y: 5, regiments: 6, upTo: 8, defence: "DEFENDED" as const }
};

describe("a flag waiting for regiments", () => {
  afterEach(() => resetClientRegiments());

  it("says which tile it waits for, the rough need and what it holds", () => {
    expect(musterStatusText(waitingFlag, 1_000)).toBe("Needs 6–8 regiments for (6, 5), defended. 3 here — call more, or attack again at a lower effort.");
  });

  // Six-player playtest 2027-01-02 (pt-predator): "Needs 12–16 regiments, 6 here, 2 coming — call more" from a march that
  // was about to attack with all eight.
  it("says when a march attacks once the rest are on their way", () => {
    const now = Date.now();
    const flag = { ...waitingFlag, mode: "MARCH" as const, nextActionAt: now + 9_000, regimentWait: { x: 6, y: 5, regiments: 12, upTo: 16, defence: "DEFENDED" as const }, regiments: Array.from({ length: 6 }, (_, i) => ({ id: `f${i}`, homeX: 5, homeY: 5, size: 100 })) };
    const coming = (count: number) => applyRegimentsMessage({
      type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: now,
      regiments: Array.from({ length: count }, (_, i) => ({ id: `t${i}`, homeX: 5, homeY: 5, size: 100, status: "TRAINING" as const, readyAt: now + 40_000, forFlagX: 5, forFlagY: 5 }))
    }, now);
    coming(2);
    expect(musterStatusText(flag, now)).toMatch(/^6 here, 2 more coming\. Attacks \(6, 5\) in about \d+s\.$/);
    coming(0);
    expect(musterStatusText(flag, now)).toMatch(/^Needs 12–16 regiments/);
    // Too few to beat what may stand there: still the player's call.
    coming(1);
    expect(musterStatusText({ ...flag, regiments: flag.regiments.slice(0, 2) }, now)).toMatch(/^Needs 12–16 regiments/);
  });

  it("keeps the old line for a flag the server sent no regiment wait", () => {
    expect(musterStatusText({ ...waitingFlag, regimentWait: undefined }, 1_000)).toMatch(/^Not enough manpower for the nearest target/);
  });

  it("lists the flag in the tracker as needing regiments", () => {
    const input = { buildSlots: { busy: 0, limit: 1 }, afcReady: 0, flags: [waitingFlag], flagCap: 1, manpowerCap: 1_000, building: [], queue: [], slotsOpen: false } as unknown as TrackerInput;
    // Round 20 (pt-predator): with nobody at home, "Call Regiment" led to a grey button, "No regiment is waiting".
    expect(trackerNeeds(input)).toEqual([expect.objectContaining({ title: "Flag (5, 5) waiting for regiments", sub: "Needs 6–8 · Train Regiment" })]);
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [{ id: "r1", homeX: 0, homeY: 0, size: 100, status: "STATIONED" }] }, 1_000);
    expect(trackerNeeds(input)).toEqual([expect.objectContaining({ sub: "Needs 6–8 · Call Regiment" })]);
  });

  // Six-player playtest 2026-12-29: "Needs you · Call Regiment" right after an attack had ordered all of them.
  it("needs nothing from the player once enough regiments are coming", () => {
    const input = { buildSlots: { busy: 0, limit: 1 }, afcReady: 0, flags: [waitingFlag], flagCap: 1, manpowerCap: 1_000, building: [], queue: [], slotsOpen: false } as unknown as TrackerInput;
    const training = (count: number) =>
      applyRegimentsMessage({
        type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000,
        regiments: Array.from({ length: count }, (_, i) => ({ id: `t${i}`, unitId: "LEVY" as const, homeX: 0, homeY: 0, size: 100, status: "TRAINING" as const, readyAt: 9_000, forFlagX: 5, forFlagY: 5 }))
      }, 1_000);
    training(5);
    expect(trackerNeeds(input)).toHaveLength(1);
    training(6);
    expect(trackerNeeds(input)).toEqual([]);
  });

  it("shows the effort presets as ratios with regiments on, manpower without", () => {
    expect(advanceEffortPresetNote("normal")).toBe("60 MP");
    regimentsOn();
    expect(["light", "normal", "extra", "double"].map((key) => advanceEffortPresetNote(key as "normal"))).toEqual(["1:1", "2:1", "3:1", "4:1"]);
    expect(describeAdvanceEffort("light")).toBe("1 per defender · the garrison is one");
    expect(describeAdvanceEffort("extra")).toBe("3 per defender · the garrison is one");
  });

  // Owner 2026-12-25: the Flags list talks about regiments too.
  it("counts a flag's regiments in the Flags list, with their strength and no fill bar", () => {
    const flag = { x: 7, y: 7, amount: 164, mode: "HOLD" as const, regiments: [{ id: "a", homeX: 1, homeY: 1, size: 100 }, { id: "b", homeX: 1, homeY: 1, size: 64 }] };
    const input = { buildSlots: { busy: 0, limit: 1 }, afcReady: 0, flags: [flag], flagCap: 1_000, manpowerCap: 1_000, building: [], queue: [], waypoints: [], slotsOpen: false, nowMs: 1_000 } as unknown as TrackerInput;
    expect(trackerHtml(input)).toContain("164");
    regimentsOn();
    const html = trackerHtml(input);
    expect(html).toContain(">2 regiments<");
    // One bar per regiment, the hurt one's strength in its label (client-regiments-roster.ts).
    expect(html.match(/class="regiment-bar /g)).toHaveLength(2);
    expect(html).toContain('aria-label="64 of 100 strength"');
    expect(html).not.toMatch(/manpower|hud-v2-tracker-bar/);
  });
});
