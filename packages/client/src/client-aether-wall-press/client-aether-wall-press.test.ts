import { describe, expect, it, vi } from "vitest";
import { pressAetherWall } from "./client-aether-wall-press.js";

const press = (directions: Array<"N" | "E" | "S" | "W">, length: 1 | 2 | 3 | undefined = 2) => {
  const deps = { directions, lengthFor: () => length, cast: vi.fn(), arm: vi.fn() };
  pressAetherWall(deps);
  return deps;
};

describe("pressing Aether Wall in a tile's menu", () => {
  // Fast playtest run 5 (pt-techtree): pressed on the tower's own tile it only said "Select one of your garrisoned
  // border tiles", so a tower with six shots had nothing to cast.
  it("lets the player pick a border tile when this one can't take a wall", () => {
    const deps = press([]);
    expect(deps.arm).toHaveBeenCalledOnce();
    expect(deps.cast).not.toHaveBeenCalled();
  });

  it("casts at once where only one way faces out", () => {
    const deps = press(["N"]);
    expect(deps.cast).toHaveBeenCalledWith("N", 2);
    expect(deps.arm).not.toHaveBeenCalled();
  });

  it("asks which way when several do", () => {
    expect(press(["N", "E"]).arm).toHaveBeenCalledOnce();
  });
});
