import { describe, expect, it, vi } from "vitest";

// A seeded world with a mountain ridge on rows 12-13 and a sea strait on rows 30-31, none of it scouted.
// Mountains can be cleared at runtime (REMOVE_MOUNTAIN, an AFC landing), so only seeded sea may block an
// unscouted tile (review of #3361: a cleared pass in fog read "No land route" and Go was held).
vi.mock("@border-empires/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@border-empires/shared")>()),
  worldSeedWasSet: () => true,
  terrainAt: (_x: number, y: number) => (y === 12 || y === 13 ? "MOUNTAIN" : y === 30 || y === 31 ? "SEA" : "LAND")
}));

import { createInitialState } from "../client-state/client-state.js";
import { marchRouteSteps } from "../client-march-sheet-truth/client-march-sheet-truth.js";
import { marchClaimTilesOnRoute } from "./client-march-claim-cost.js";

const state = () => Object.assign(createInitialState(), { me: "me" });
const keyFor = (x: number, y: number): string => `${x},${y}`;

describe("march route over unscouted seeded terrain", () => {
  it("routes through an unscouted seeded mountain", () => {
    expect(marchRouteSteps(state(), { x: 20, y: 10 }, { x: 20, y: 15 })).toBe(5);
  });

  it("does not route across an unscouted seeded sea strait", () => {
    expect(marchRouteSteps(state(), { x: 20, y: 28 }, { x: 20, y: 33 })).toBeUndefined();
  });

  it("matches the server's route cap (60 steps + 2), so a 61-step route still counts", () => {
    expect(marchRouteSteps(state(), { x: 100, y: 40 }, { x: 161, y: 40 })).toBe(61);
  });

  it("does not price unscouted sea on the line as a claim", () => {
    const claims = marchClaimTilesOnRoute(state(), { x: 20, y: 28 }, { x: 20, y: 33 }, keyFor);
    expect(claims.map((p) => p.y)).toEqual([29, 29, 29, 32, 32, 32]);
  });
});
