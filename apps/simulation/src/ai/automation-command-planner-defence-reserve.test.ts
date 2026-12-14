import { describe, expect, it } from "vitest";
import { aiWarReserveManpower } from "@border-empires/shared";

import {
  spendableBuildManpowerForPlanner,
  spendableDefenceManpowerForPlanner,
  spendableManpowerForPlanner
} from "./automation-command-planner-war-reserve.js";

const base = { sessionPrefix: "ai-runtime", manpowerCapacity: 12_330, manpower: 1_000 };

describe("defence reserve", () => {
  it("keeps the war reserve closed to defence while calm", () => {
    expect(aiWarReserveManpower(12_330)).toBeGreaterThan(1_000);
    expect(spendableDefenceManpowerForPlanner(base)).toBe(spendableBuildManpowerForPlanner(base));
  });

  it("opens the whole pool to defence while threatened, and only to defence", () => {
    const threatened = { ...base, defenceThreatened: true };
    expect(spendableDefenceManpowerForPlanner(threatened)).toBe(1_000);
    expect(spendableBuildManpowerForPlanner(threatened)).toBe(spendableBuildManpowerForPlanner(base));
    expect(spendableManpowerForPlanner(threatened)).toBe(0);
  });

  it("does nothing for non-AI sessions", () => {
    expect(spendableDefenceManpowerForPlanner({ ...base, sessionPrefix: "system-runtime", defenceThreatened: true })).toBe(spendableBuildManpowerForPlanner({ ...base, sessionPrefix: "system-runtime" }));
  });
});
