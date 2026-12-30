import { describe, expect, it } from "vitest";
import { compassDirection } from "./compass-direction.js";

describe("compassDirection", () => {
  it("names the nearest of eight directions, with south down the map", () => {
    const from = { x: 50, y: 50 };
    expect(compassDirection(from, { x: 80, y: 20 }, 100, 100)).toBe("northeast");
    expect(compassDirection(from, { x: 50, y: 70 }, 100, 100)).toBe("south");
    expect(compassDirection(from, { x: 20, y: 48 }, 100, 100)).toBe("west");
    expect(compassDirection(from, from, 100, 100)).toBeUndefined();
  });

  it("goes the short way round the world's edges", () => {
    expect(compassDirection({ x: 95, y: 5 }, { x: 5, y: 95 }, 100, 100)).toBe("northeast");
  });
});
