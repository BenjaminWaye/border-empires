import { describe, expect, it } from "vitest";
import { AETHER_BRIDGE_MAX_SEA_TILES } from "../server-game-constants/server-game-constants.js";
import { aetherBridgeOrigin, aetherBridgeSeaTiles } from "./aether-bridge-path.js";

// Land at x <= 0 and x >= 12, an islet at (6, 3).
const isSea = (x: number, y: number): boolean => x > 0 && x < 12 && !(x === 6 && y === 3);

describe("where an Aether Bridge reaches", () => {
  it("counts the sea it crosses, and stops at land in the way", () => {
    expect(aetherBridgeSeaTiles(isSea, 0, 0, 5, 0)).toBe(4);
    expect(aetherBridgeSeaTiles(isSea, 0, 3, 12, 3)).toBeUndefined();
    expect(aetherBridgeSeaTiles(isSea, 0, 0, 1, 0)).toBe(0);
  });

  it("starts from the nearest shore with a clear crossing, up to the longest bridge", () => {
    const far = AETHER_BRIDGE_MAX_SEA_TILES + 1;
    expect(aetherBridgeOrigin([{ x: 0, y: 0 }, { x: 0, y: 2 }], isSea, far, 0)).toMatchObject({ x: 0, y: 0, seaTiles: AETHER_BRIDGE_MAX_SEA_TILES });
    expect(aetherBridgeOrigin([{ x: 0, y: 0 }], isSea, far + 1, 0)).toBeUndefined();
    expect(aetherBridgeOrigin([], isSea, 5, 0)).toBeUndefined();
  });
});
