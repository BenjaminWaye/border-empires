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
    expect(regimentFlagStatus("Holding 100 manpower at (368, 163).", one, "")).toBe("Strength 100.");
    expect(regimentFlagStatus("Holding the border with 100 manpower.", one, "")).toBe("Strength 100. Holding the border with 1 regiment.");
  });
});
