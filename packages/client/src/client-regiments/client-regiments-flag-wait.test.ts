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
    expect(musterStatusText(waitingFlag, 1_000)).toBe("Needs 6–8 regiments for (6, 5), defended. 3 here — call more or lower the effort.");
  });

  // Owner 2026-12-27: a flag on standing orders waits out battles below 50% odds, and says so.
  it("says its odds are too low, on a Hold the border flag too", () => {
    const low = { ...waitingFlag, insufficientManpower: false, regimentWait: undefined, oddsTooLow: { x: 6, y: 5 } };
    expect(musterStatusText(low, 1_000)).toBe("Odds too low at (6, 5). Raise the effort, or attack it yourself.");
    expect(musterStatusText({ ...low, mode: "HOLD", focus: "BORDER" }, 1_000)).toContain("Odds too low");
    const input = { buildSlots: { busy: 0, limit: 1 }, afcReady: 0, flags: [low], flagCap: 1, manpowerCap: 1_000, building: [], queue: [], slotsOpen: false } as unknown as TrackerInput;
    expect(trackerNeeds(input)).toEqual([expect.objectContaining({ title: "Flag (5, 5) waiting: odds too low" })]);
  });

  it("keeps the old line for a flag the server sent no regiment wait", () => {
    expect(musterStatusText({ ...waitingFlag, regimentWait: undefined }, 1_000)).toMatch(/^Not enough manpower for the nearest target/);
  });

  it("lists the flag in the tracker as needing regiments", () => {
    const input = { buildSlots: { busy: 0, limit: 1 }, afcReady: 0, flags: [waitingFlag], flagCap: 1, manpowerCap: 1_000, building: [], queue: [], slotsOpen: false } as unknown as TrackerInput;
    expect(trackerNeeds(input)).toEqual([expect.objectContaining({ title: "Flag (5, 5) waiting for regiments", sub: "Needs 6–8 · Call Regiment" })]);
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
