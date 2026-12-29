// Owner 2026-12-25: "talk about regiments instead of manpower".
import { describe, expect, it } from "vitest";
import { regimentCountText, regimentFlagStatus } from "./client-regiments-flag-text.js";

const one = [{ id: "a", homeX: 1, homeY: 1, size: 100 }];

describe("a regiment flag's text", () => {
  it("counts regiments", () => {
    expect(regimentCountText(undefined)).toBe("No regiments");
    expect(regimentCountText(one)).toBe("1 regiment");
  });

  it("drops the Holding line and says regiments where it said manpower", () => {
    expect(regimentFlagStatus("Holding 100 manpower at (368, 163).", one, "")).toBe("");
    expect(regimentFlagStatus("Holding the border with 100 manpower.", one, "")).toBe("Holding the border with 1 regiment.");
  });

  // 2026-12-29: a flag at the end of its march said "Holding 6 regiments; Clear returns it", but the button is Disband Flag.
  it("says what Disband Flag does with its regiments", () => {
    expect(regimentFlagStatus("Awaiting orders. Holding 100 manpower; Clear returns it.", one, "")).toBe("Awaiting orders. Holding 1 regiment. Disband Flag sends it home.");
    expect(regimentFlagStatus("The march on (3, 4) stopped: no land route from here. Clear returns the manpower.", one, "")).toBe("The march on (3, 4) stopped: no land route from here. Disband Flag sends it home.");
    expect(regimentFlagStatus("Awaiting orders. Holding 200 manpower; Clear returns it.", [...one, { ...one[0]!, id: "b" }], "")).toBe("Awaiting orders. Holding 2 regiments. Disband Flag sends them home.");
    expect(regimentFlagStatus("Awaiting orders. Holding 0 manpower; Clear returns it.", undefined, "")).toBe("Awaiting orders. Holding no regiments.");
  });
});
