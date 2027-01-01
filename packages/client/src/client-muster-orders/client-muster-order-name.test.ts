import { describe, expect, it } from "vitest";
import { flagOrderName } from "./client-muster-order-name.js";

const flag = (mode: "HOLD" | "ADVANCE", focus?: "TOWNS" | "BORDER") => ({ x: 3, y: 4, muster: { mode, focus } });
const waiting = (order: "stay" | "towns" | "hold") => ({ launchFlagOrders: new Map([["flag:3,4", { order }]]) });

// Six-player playtest 2027-01-07 (pt-warlord): "I picked Take towns, and the flag came up as Stay".
describe("the order of a flag a launch raised", () => {
  it("names the order that waits for the first attacks to go out", () => {
    expect(flagOrderName(waiting("towns"), flag("HOLD"))).toBe("Take towns after this attack");
    expect(flagOrderName(waiting("towns"), flag("ADVANCE", "TOWNS"))).toBe("Take towns");
  });

  it("is the flag's own with none waiting", () => {
    expect(flagOrderName(waiting("stay"), flag("HOLD"))).toBe("Stay");
    expect(flagOrderName({}, flag("HOLD", "BORDER"))).toBe("Hold border");
    expect(flagOrderName(waiting("hold"), flag("HOLD", "BORDER"))).toBe("Hold border");
  });
});
