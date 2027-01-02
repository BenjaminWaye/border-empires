import { describe, expect, it } from "vitest";
import { REGIMENT_EFFORT_RATIOS, regimentDefenceBand, regimentEffortCommit, regimentEffortRatio, regimentNeedText, regimentWaitFor, regimentWaitText, regimentsForFloor } from "./regiment-flag-sizing.js";

describe("regiment flag sizing", () => {
  it("reads Normal, Extra and Double effort as 2:1, 3:1 and 4:1", () => {
    expect([undefined, 30, 60, 90, 120, 500].map(regimentEffortRatio)).toEqual([2, 1, 2, 3, 4, 4]);
    // Below Light still reads as 1:1.
    expect(regimentEffortRatio(5)).toBe(1);
    expect(REGIMENT_EFFORT_RATIOS.map((ratio) => regimentEffortRatio(regimentEffortCommit(ratio)))).toEqual([1, 2, 3, 4]);
  });

  it("covers a tile's own cost in whole regiments", () => {
    expect([60, 100, 150, 600].map(regimentsForFloor)).toEqual([1, 1, 2, 6]);
  });

  it("bands the defence by its units, militia included", () => {
    expect([1, 2, 3, 4, 5, 9].map(regimentDefenceBand)).toEqual(["LIGHT", "LIGHT", "DEFENDED", "DEFENDED", "HEAVY", "HEAVY"]);
  });

  it("gives the exact need for open land and only a range for guarded land", () => {
    expect(regimentWaitFor(1, 2, 1, 3, undefined)).toEqual({ x: 1, y: 2, regiments: 1 });
    // 3 or 4 units both read "defended": 6-8 at 2:1, whichever it really is.
    expect(regimentWaitFor(1, 2, 1, 2, 3)).toEqual(regimentWaitFor(1, 2, 1, 2, 4));
    expect(regimentWaitFor(1, 2, 1, 2, 3)).toEqual({ x: 1, y: 2, regiments: 6, upTo: 8, defence: "DEFENDED" });
    expect(regimentWaitFor(1, 2, 1, 4, 7)).toEqual({ x: 1, y: 2, regiments: 20, defence: "HEAVY" });
  });

  it("says what the flag needs and holds", () => {
    expect(regimentNeedText({ x: 0, y: 0, regiments: 20, defence: "HEAVY" })).toBe("20+");
    // Round 22 (pt-warlord): "Needs 4–8 regiments, 6 here", and the army stood still.
    expect(regimentWaitText({ x: 5, y: 6, regiments: 4, upTo: 8, defence: "LIGHT" }, 6)).toContain("Needs up to 8 full-strength regiments for (5, 6)");
    expect(regimentNeedText({ x: 5, y: 6, regiments: 4, upTo: 8, defence: "LIGHT" }, 8)).toBe("8 full-strength");
    expect(regimentWaitText({ x: 5, y: 6, regiments: 4, upTo: 8, defence: "LIGHT" }, 3)).toBe("Needs 4–8 regiments for (5, 6), lightly defended. 3 here — call more, or attack again at a lower effort.");
    // Six-player playtest 2026-12-29: "call more" while all three were already in training.
    expect(regimentWaitText({ x: 5, y: 6, regiments: 3 }, 0, 3)).toBe("Needs 3 regiments for (5, 6). 0 here, 3 coming.");
    expect(regimentWaitText({ x: 5, y: 6, regiments: 3 }, 0, 1)).toBe("Needs 3 regiments for (5, 6). 0 here, 1 coming — call more, or attack again at a lower effort.");
    expect(regimentWaitText({ x: 5, y: 6, regiments: 1 }, 0)).toBe("Needs 1 regiment for (5, 6). 0 here — call more.");
  });
});
