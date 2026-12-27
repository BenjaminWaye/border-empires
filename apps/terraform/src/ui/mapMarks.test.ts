import { describe, expect, it } from "vitest";
import { oneEach } from "./mapMarks.js";

describe("map labels", () => {
  it("share a line when they stand on the same hex", () => {
    // Playtest: "Garden city?" sat under "Dunmar's target", and "At risk" covered the upgrade numbers.
    const marks = oneEach([{ hex: 4, label: "+3", color: "#fff", lift: 0.5 }, { hex: 5, label: "+2", color: "#fff", lift: 0.5 }, { hex: 4, icon: "coins" }, { hex: 4, label: "At risk", color: "#f00", lift: 1.5 }]);
    expect(marks).toEqual([{ hex: 4, label: "+3, At risk", color: "#fff", lift: 1.5 }, { hex: 5, label: "+2", color: "#fff", lift: 0.5 }, { hex: 4, icon: "coins" }]);
  });
});
