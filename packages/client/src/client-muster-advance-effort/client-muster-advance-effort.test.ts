import { describe, expect, it } from "vitest";
import { describeAdvanceEffort } from "./client-muster-advance-effort.js";

describe("describeAdvanceEffort", () => {
  it("explains the odds boost for Extra and Double", () => {
    expect(describeAdvanceEffort("normal")).toContain("just its target's floor");
    expect(describeAdvanceEffort("extra")).toContain("×1.5 odds");
    expect(describeAdvanceEffort("double")).toContain("×2 odds");
  });
});
