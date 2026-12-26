import { describe, expect, it } from "vitest";
import { REGIMENT_MARCH_MS_PER_TILE, MUSTER_TRANSIT_MS_PER_TILE } from "@border-empires/shared";
import { regimentTimeLeft } from "./client-regiments-time.js";

describe("regiment times", () => {
  it("says seconds under a minute, minutes and seconds under ten, whole minutes past that", () => {
    expect(regimentTimeLeft(44_100)).toBe("45s");
    expect(regimentTimeLeft(65_000)).toBe("1m 05s");
    expect(regimentTimeLeft(30 * 60_000)).toBe("30m");
    expect(regimentTimeLeft(-5)).toBe("0s");
  });

  // Owner 2026-12-23: "make the regiments walk the same speed as when attacking / marching".
  it("marches as fast as a flag", () => {
    expect(REGIMENT_MARCH_MS_PER_TILE).toBe(MUSTER_TRANSIT_MS_PER_TILE);
  });
});
