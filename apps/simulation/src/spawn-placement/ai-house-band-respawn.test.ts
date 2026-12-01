// Owner decision 2026-11-30: every human re-landing uses the join rule (PR #3118):
// land 20-35 tiles from the nearest AI House. Both knock-out paths used to keep
// the farthest-site pick, 52 tiles from the AI House on this map.
import { describe, expect, it, vi } from "vitest";

import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, submitRedeployHouse } from "../runtime/runtime.test-helpers.js";
import type { AiHouseBandPath } from "./ai-house-band.js";
import { BAND_SITE, bandTestFairSpawnSites, buildBandTestTiles, landingOf, withOwner } from "./ai-house-band.test-helpers.js";

const aiDistance = (site: { x: number; y: number }): number => Math.max(Math.abs(site.x - 59), Math.abs(site.y - 59));

// A human House with no land on a map where one AI House holds (59,59).
const runtimeWithFallenHuman = (fallenIsAi = false) => {
  const picks: AiHouseBandPath[] = [];
  const runtime = new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([["ai-1", buildPlayer("ai-1", { isAi: true })], ["fallen", buildPlayer("fallen", { isAi: fallenIsAi })]]),
    initialState: { tiles: withOwner(buildBandTestTiles(), 59, 59, "ai-1", "SETTLED"), activeLocks: [], fairSpawnSites: bandTestFairSpawnSites() },
    onSpawnAiBandPick: (path) => picks.push(path)
  });
  return { runtime, picks };
};

type RespawnInternals = {
  respawnIfEliminated: (playerId: string, commandId: string) => void;
  respawnPlayerOnUnownedLand: (playerId: string, commandId: string) => boolean;
};
const internals = (runtime: SimulationRuntime): RespawnInternals => runtime as unknown as RespawnInternals;

describe("knock-out re-landings use the AI House band", () => {
  it("respawnIfEliminated (Redeploy) lands a human 20-35 tiles from the nearest AI House, not at the farthest site", async () => {
    const { runtime, picks } = runtimeWithFallenHuman();
    submitRedeployHouse(runtime, "fallen");
    await vi.waitFor(() => expect(landingOf(runtime, "fallen")).toBeDefined());
    expect(landingOf(runtime, "fallen")).toEqual(BAND_SITE);
    expect(picks).toEqual(["band"]);
  });

  it("respawnPlayerOnUnownedLand lands a human 20-35 tiles from the nearest AI House, not at the farthest site", () => {
    const { runtime, picks } = runtimeWithFallenHuman();
    expect(internals(runtime).respawnPlayerOnUnownedLand("fallen", "recovery-1")).toBe(true);
    expect(landingOf(runtime, "fallen")).toEqual(BAND_SITE);
    expect(picks).toEqual(["band"]);
  });

  it("leaves an AI House's knock-out re-landing on the farthest-site pick", () => {
    const { runtime, picks } = runtimeWithFallenHuman(true);
    internals(runtime).respawnIfEliminated("fallen", "elimination-1");
    expect(aiDistance(landingOf(runtime, "fallen")!)).toBe(52);
    expect(picks).toEqual([]);
  });
});
