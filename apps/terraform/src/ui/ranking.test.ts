import { describe, expect, it } from "vitest";
import { paceOf } from "./ranking.js";

describe("the last night, told House by House", () => {
  it("gives every House time to be read, and longer to the player and the leaders", () => {
    // The owner: "The end went a bit fast when the score list updated live."
    const { starts, end } = paceOf([4, 0, 6, 2, 5, 1, 3, 7]);
    const turns = starts.map((start, i) => (starts[i + 1] ?? end) - start);
    expect(starts[0]).toBeGreaterThanOrEqual(2500);
    expect(Math.min(...turns)).toBeGreaterThanOrEqual(1500);
    for (const i of [1, 5, 6, 7]) expect(turns[i]).toBeGreaterThan(turns[0] ?? Infinity);
    expect(end).toBeLessThan(25_000);
  });
});
