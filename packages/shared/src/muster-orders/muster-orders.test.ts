import { describe, expect, it } from "vitest";
import { isLocalSupplyCut, musterFocusFitsMode, musterStageLimit } from "./muster-orders.js";

type T = { ownerId?: string; ownershipState?: string; terrain?: string };

// A map from rows of text: "e" enemy frontier, "E" enemy settled, "." empty land.
const grid = (rows: string[]): ((x: number, y: number) => T | undefined) => (x, y) => {
  const ch = rows[y]?.[x];
  if (ch === undefined) return undefined;
  if (ch === "e") return { ownerId: "enemy", ownershipState: "FRONTIER", terrain: "LAND" };
  if (ch === "E") return { ownerId: "enemy", ownershipState: "SETTLED", terrain: "LAND" };
  return { terrain: "LAND" };
};

const cut = (rows: string[], x: number, y: number): boolean => {
  const at = grid(rows);
  return isLocalSupplyCut({ x, y, ...at(x, y) }, at);
};

describe("muster orders", () => {
  it("knows which focus goes with which mode", () => {
    expect(musterFocusFitsMode("HOLD", "BORDER")).toBe(true);
    expect(musterFocusFitsMode("ADVANCE", "BORDER")).toBe(false);
    expect(musterFocusFitsMode("ADVANCE", "TOWNS")).toBe(true);
    expect(musterFocusFitsMode("MARCH", "LOSSES")).toBe(false);
  });

  it("stages up to the spending limit when one is set", () => {
    expect(musterStageLimit(400, undefined)).toBe(400);
    expect(musterStageLimit(400, 0)).toBe(400);
    expect(musterStageLimit(400, 250)).toBe(250);
    expect(musterStageLimit(200, 250)).toBe(200);
  });

  it("finds a frontier tile a thin chain of supply hangs on", () => {
    expect(cut(["...", "EeE", "..."], 1, 1)).toBe(true);
    expect(cut(["E..", ".e.", "..e"], 1, 1)).toBe(true);
  });

  it("doesn't flag a tile at the end of a chain, inside a block, or settled land", () => {
    expect(cut(["...", "Ee.", "..."], 1, 1)).toBe(false);
    expect(cut(["EEE", "Ee.", "..."], 1, 1)).toBe(false);
    expect(cut(["...", "EEE", "..."], 1, 1)).toBe(false);
  });
});
