import { describe, expect, it, vi } from "vitest";
import type { Tile } from "../client-types.js";
import { parkedTargetStands } from "./client-regiments-parked-attack.js";

// Six-player playtest 2027-01-01, pt-explorer: both regiments reached the flag and "then nothing happened".
describe("an attack whose target changed hands while it waited", () => {
  const entry = { targetX: 4, targetY: 5, fromX: 3, fromY: 5, musterTileKey: "3,5" };
  const check = (target: Partial<Tile> | undefined) => {
    const pushFeed = vi.fn();
    const stands = parkedTargetStands({ me: "me" }, entry, target && { x: 4, y: 5, terrain: "LAND", ...target }, pushFeed);
    return { stands, said: pushFeed.mock.calls[0]?.[0] };
  };

  it("goes on, ends quietly once it is the player's, and is called off aloud when nobody holds it", () => {
    expect(check({ ownerId: "foe" })).toEqual({ stands: true, said: undefined });
    expect(check({ ownerId: "me" })).toEqual({ stands: false, said: undefined });
    expect(check({})).toEqual({ stands: false, said: "Nobody holds (4, 5) any more · attack called off" });
  });
});
