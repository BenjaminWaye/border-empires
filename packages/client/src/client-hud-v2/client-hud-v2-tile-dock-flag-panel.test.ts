import { describe, expect, it } from "vitest";
import { panelAfterBarAction } from "./client-hud-v2-tile-dock.js";

// Owner 2026-12-23: "Whenever I press train regiment on the flag it closes the flag" -- and it must be pressable
// several times in a row.
describe("the Flag panel after an action", () => {
  it("stays open after Train Regiment, Call Regiment, Call All and Grow Flag", () => {
    for (const id of ["muster_train_regiment", "muster_call_regiment", "muster_call_all_regiments", "muster_expand_cap"]) {
      expect(panelAfterBarAction("flag", id)).toBe("flag");
    }
  });

  it("closes after any other action, and other panels still close", () => {
    expect(panelAfterBarAction("flag", "muster_remove")).toBeUndefined();
    expect(panelAfterBarAction("build", "muster_train_regiment")).toBeUndefined();
  });
});
