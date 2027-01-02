import { describe, expect, it } from "vitest";
import { musterFlagCap } from "@border-empires/shared";
import { musterFlagCapFor } from "./muster-fill-pause.js";

// Owner 2026-12-23: "Remove the flag capacity ... there is no capacity to a flag when we have regiments."
describe("a flag's cap with regiments on", () => {
  it("has none for a human's flag, so its orders wait for regiments instead of skipping a target as too big", () => {
    expect(musterFlagCapFor(1_170, 0, { isAi: false }, true)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("keeps musterFlagCap for AI flags and while regiments are off", () => {
    expect(musterFlagCapFor(1_170, 2, { isAi: true }, true)).toBe(musterFlagCap(1_170, 2));
    expect(musterFlagCapFor(1_170, 2, { isAi: false }, false)).toBe(musterFlagCap(1_170, 2));
  });
});
