import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { flagOrderName } from "./client-muster-order-name.js";

const flag = (mode: "HOLD" | "ADVANCE", focus?: "TOWNS" | "BORDER") => ({ x: 3, y: 4, muster: { mode, focus } });
const waiting = (order: "stay" | "towns" | "hold") => ({ launchFlagOrders: new Map([["flag:3,4", { order }]]) });

// Six-player playtest 2027-01-07 (pt-warlord): "I picked Take towns, and the flag came up as Stay".
afterEach(() => resetClientRegiments());

describe("the order of a flag a launch raised", () => {
  it("names the order that waits for the first attacks to go out", () => {
    expect(flagOrderName(waiting("towns"), flag("HOLD"))).toBe("Take towns after this attack");
    expect(flagOrderName(waiting("towns"), flag("ADVANCE", "TOWNS"))).toBe("Take towns");
  });

  // Round 19 (pt-predator): a confirmed attack waited on its flag, which read "Stay".
  it("says an attack waits for its regiments", () => {
    const parked = { pendingMusterAttacks: [{ musterTileKey: "3,4" }] };
    expect(flagOrderName(parked, flag("HOLD"))).toBe("Stay");
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [] });
    expect(flagOrderName(parked, flag("HOLD"))).toBe("Attacks when regiments arrive");
    expect(flagOrderName({ pendingMusterAttacks: [{ musterTileKey: "9,9" }] }, flag("HOLD"))).toBe("Stay");
    expect(flagOrderName({ ...waiting("towns"), ...parked }, flag("HOLD"))).toBe("Take towns after this attack");
  });

  it("is the flag's own with none waiting", () => {
    expect(flagOrderName(waiting("stay"), flag("HOLD"))).toBe("Stay");
    expect(flagOrderName({}, flag("HOLD", "BORDER"))).toBe("Hold border");
    expect(flagOrderName(waiting("hold"), flag("HOLD", "BORDER"))).toBe("Hold border");
  });
});
