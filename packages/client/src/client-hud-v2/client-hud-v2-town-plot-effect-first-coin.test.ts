import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { plotBuildEffectText } from "./client-hud-v2-town-plot-effect.js";

const state = { domainIds: [] };
const tile = (town: object): Tile => ({ x: 1, y: 1, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { populationTier: "TOWN", isFed: true, goldPerMinute: 0, manufactoryCount: 0, ...town } }) as unknown as Tile;

describe("what the first Manufactory pays", () => {
  it("shows the town's own coin starting", () => {
    expect(plotBuildEffectText(state, tile({ baseGoldPerMinute: 2 / 288, supportCurrent: 8, supportMax: 8 }), "MANUFACTORY", 1)).toMatch(/^Town coin 0 → (1\d|2\d)\/day/);
  });
  it("still shows a gain while the town's plots or base haven't arrived", () => {
    expect(plotBuildEffectText(state, tile({}), "MANUFACTORY", 1)).toMatch(/^Town coin 0 → (1\d|2\d)\/day/);
  });
});
