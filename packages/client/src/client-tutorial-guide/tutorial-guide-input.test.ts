// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { tileKey } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
// Imported here, not inside each test: loading client state takes seconds and timed tests out under load.
import { buildGuideInput, resetGuideInputCacheForTests, scanGuideTiles } from "./tutorial-guide-input.js";
import { createInitialState } from "../client-state/client-state.js";
import { markOnboardingChecklistCompleted } from "../client-onboarding-checklist/client-onboarding-checklist-storage.js";
import { markGuideStepsCompleted, resetGuideStorageMemoryForTests } from "./tutorial-guide-storage.js";
import { scanGuideFootholdTargets } from "./tutorial-guide-foothold-targets.js";

const ME = "p1";
const map = (tiles: Array<Partial<Tile> & { x: number; y: number }>): ReadonlyMap<string, Tile> =>
  new Map(tiles.map((t) => [tileKey(t.x, t.y), { terrain: "LAND", ...t } as Tile]));

describe("scanGuideTiles", () => {
  it("does not count a Relay Beacon as the first building (it needs no Manifest), but counts any other structure", () => {
    const beaconOnly = map([{ x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED", economicStructure: { ownerId: ME, type: "RELAY_BEACON" } as never }]);
    expect(scanGuideTiles(beaconOnly, ME, undefined).ownsBuiltStructure).toBe(false);
    // It does complete the guide's own Relay Beacon step.
    expect(scanGuideTiles(beaconOnly, ME, undefined).ownsRelayBeacon).toBe(true);
    const garden = map([{ x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED", economicStructure: { ownerId: ME, type: "HYDROGARDEN" } as never }]);
    expect(scanGuideTiles(garden, ME, undefined).ownsBuiltStructure).toBe(true);
    expect(scanGuideTiles(garden, ME, undefined).ownsRelayBeacon).toBe(false);
  });

  it("targets the player's own garrisoned towns for the Manufactory, nearest home first", () => {
    const town = { town: { type: "MARKET", populationTier: "TOWN" } as never };
    const tiles = map([
      { x: 9, y: 0, ownerId: ME, ownershipState: "SETTLED", ...town },
      { x: 1, y: 0, ownerId: ME, ownershipState: "SETTLED", ...town },
      { x: 2, y: 0, ownerId: ME, ownershipState: "FRONTIER", ...town },
      { x: 3, y: 0, ...town },
      { x: 4, y: 0, ownerId: ME, ownershipState: "SETTLED", resource: "FARM" },
      // The spawn SETTLEMENT can't support economic structures, so it is never a Manufactory target.
      { x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "SETTLEMENT" } as never }
    ]);
    expect(scanGuideTiles(tiles, ME, { x: 0, y: 0 }).buildTargetTiles).toEqual([
      { x: 1, y: 0 },
      { x: 9, y: 0 }
    ]);
  });

  it("targets own garrisoned border tiles that touch another owner for the muster flag", () => {
    const tiles = map([
      { x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED" },
      { x: 1, y: 0, ownerId: ME, ownershipState: "SETTLED" },
      { x: 2, y: 0, ownerId: "barbarian" }
    ]);
    const scan = scanGuideTiles(tiles, ME, { x: 0, y: 0 });
    expect(scan.musterTargetTiles).toEqual([{ x: 1, y: 0 }]);
    expect(scan.musterFlagTiles).toEqual([]);
  });

  it("falls back to the border tiles facing the enemy when no own tile touches another owner", () => {
    // Regression (2026-11-21 playtest): Planetary Defense seen across neutral land unlocked mustering,
    // but no own tile touched it, so "a marked border tile" marked nothing.
    const tiles = map([
      { x: 5, y: 5, ownerId: ME, ownershipState: "SETTLED" },
      { x: 6, y: 5, ownerId: ME, ownershipState: "SETTLED" },
      { x: 7, y: 5, ownerId: ME, ownershipState: "SETTLED" },
      { x: 8, y: 5 },
      { x: 9, y: 5 },
      { x: 10, y: 5, ownerId: "barbarian" },
      { x: 4, y: 5 },
      // Interior tile: every neighbour is the player's or water.
      { x: 6, y: 6, ownerId: ME, ownershipState: "SETTLED" },
      { x: 6, y: 4, terrain: "SEA" },
      { x: 5, y: 6, ownerId: ME, ownershipState: "SETTLED" },
      { x: 7, y: 6, ownerId: ME, ownershipState: "SETTLED" },
      { x: 6, y: 7, ownerId: ME, ownershipState: "SETTLED" }
    ]);
    const targets = scanGuideTiles(tiles, ME, { x: 5, y: 5 }).musterTargetTiles;
    expect(targets.length).toBeGreaterThan(0);
    expect(targets[0]).toEqual({ x: 7, y: 5 });
    expect(targets).not.toContainEqual({ x: 6, y: 5 });
  });

  it("marks own FRONTIER border tiles when the settled core is ringed by fresh claims", () => {
    const tiles = map([
      { x: 4, y: 5, ownerId: ME, ownershipState: "FRONTIER" },
      { x: 5, y: 5, ownerId: ME, ownershipState: "SETTLED" },
      { x: 6, y: 5, ownerId: ME, ownershipState: "FRONTIER" },
      { x: 7, y: 5 },
      { x: 3, y: 5 },
      { x: 12, y: 5, ownerId: "barbarian" },
      { x: 5, y: 4, terrain: "SEA" },
      { x: 5, y: 6, terrain: "SEA" }
    ]);
    const targets = scanGuideTiles(tiles, ME, { x: 5, y: 5 }).musterTargetTiles;
    expect(targets[0]).toEqual({ x: 6, y: 5 });
    expect(targets).not.toContainEqual({ x: 5, y: 5 });
  });
});

describe("buildGuideInput", () => {
  it("rescans tiles after a chunk load, which writes tiles without bumping tilesRevision", async () => {
    resetGuideInputCacheForTests();
    const state = createInitialState();
    state.me = ME;
    state.tiles.set(tileKey(0, 0), { x: 0, y: 0, terrain: "LAND", ownerId: ME, ownershipState: "SETTLED" } as Tile);
    expect(buildGuideInput(state).checklist.townFound).toBe(false);
    state.tiles.set(tileKey(2, 0), { x: 2, y: 0, terrain: "LAND", town: { type: "MARKET", populationTier: "TOWN" } } as Tile);
    state.chunkFullCount += 1;
    expect(buildGuideInput(state).checklist.townFound).toBe(true);
  });

  it("judges the foothold from live tiles, not the checklist's account-wide completed flag", async () => {
    // Regression: an account that once finished the New empire checklist (a past
    // season, or before Restart guide) had every foothold step ticked on load.
    resetGuideInputCacheForTests();
    const state = createInitialState();
    state.me = ME;
    state.authEmail = "veteran@example.com";
    markOnboardingChecklistCompleted(state.authEmail);
    state.tiles.set(tileKey(0, 0), { x: 0, y: 0, terrain: "LAND", ownerId: ME, ownershipState: "SETTLED" } as Tile);
    state.tiles.set(tileKey(2, 0), { x: 2, y: 0, terrain: "LAND", town: { type: "MARKET", populationTier: "TOWN" } } as Tile);
    state.tilesRevision += 1;
    try {
      const { checklist } = buildGuideInput(state);
      expect(checklist.townFound).toBe(true);
      expect(checklist.townExpanded).toBe(false);
      expect(checklist.foodExpanded).toBe(false);
    } finally {
      window.localStorage.clear();
    }
  });

  it("stops scanning the foothold once the guide's own foothold steps are saved", async () => {
    resetGuideInputCacheForTests();
    const state = createInitialState();
    state.me = ME;
    state.authEmail = "player@example.com";
    state.tiles.set(tileKey(0, 0), { x: 0, y: 0, terrain: "LAND", ownerId: ME, ownershipState: "SETTLED" } as Tile);
    try {
      expect(buildGuideInput(state).checklist.step).not.toBe("DONE");
      markGuideStepsCompleted(["foothold-find-town", "foothold-take-town", "foothold-find-food", "foothold-take-food"], state.authEmail);
      // Same tiles revision: the saved progress alone refreshes the cache.
      expect(buildGuideInput(state).checklist.step).toBe("DONE");
    } finally {
      window.localStorage.clear();
      resetGuideStorageMemoryForTests();
    }
  });
});

describe("scanGuideFootholdTargets", () => {
  it("splits own frontier towns and food (Garrison) from neutral ones seen (Expand To), ignoring enemy, garrisoned and spawn-settlement tiles", async () => {
    const town = (populationTier: string) => ({ town: { type: "MARKET", populationTier } as never });
    const tiles = map([
      { x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED", ...town("SETTLEMENT") },
      { x: 2, y: 0, ownerId: ME, ownershipState: "FRONTIER", ...town("TOWN") },
      { x: 9, y: 0, ...town("TOWN") },
      { x: 12, y: 0, fogged: true, ...town("TOWN") },
      { x: 14, y: 0, ownerId: "rival", ownershipState: "SETTLED", ...town("TOWN") },
      { x: 16, y: 0, ownerId: ME, ownershipState: "SETTLED", ...town("CITY") },
      { x: 1, y: 1, ownerId: ME, ownershipState: "FRONTIER", resource: "FISH" },
      { x: 3, y: 3, resource: "FARM" },
      { x: 4, y: 4, resource: "FARM", fogged: true },
      { x: 5, y: 5, ownerId: ME, ownershipState: "SETTLED", resource: "FARM" },
      { x: 6, y: 6, resource: "TITANIUM" },
      { x: 7, y: 7, ownerId: ME, ownershipState: "FRONTIER", resource: "FARM", optimisticPending: "expand" }
    ]);
    expect(scanGuideFootholdTargets(tiles.values(), ME, () => 0, () => true)).toEqual({
      // Fogged neutral towns and food count: a scout drone's reveal drops back to fog behind it.
      town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [{ x: 2, y: 0 }], expand: [{ x: 9, y: 0 }, { x: 12, y: 0 }] },
      food: { outOfReach: 0, unreachable: 0, pending: [{ x: 7, y: 7 }], garrison: [{ x: 1, y: 1 }], expand: [{ x: 3, y: 3 }, { x: 4, y: 4 }] }
    });
  });
});

describe("rival House contact and diplomacy", () => {
  it("counts another House's land, not Planetary Defense, and marks diplomacy used once a truce is offered", async () => {
    resetGuideInputCacheForTests();
    const state = createInitialState();
    state.me = ME;
    state.tiles.set(tileKey(5, 5), { x: 5, y: 5, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" } as Tile);
    state.tilesRevision += 1;
    expect(buildGuideInput(state).rivalHouseMet).toBe(false);
    state.tiles.set(tileKey(6, 5), { x: 6, y: 5, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED" } as Tile);
    state.tilesRevision += 1;
    expect(buildGuideInput(state).rivalHouseMet).toBe(true);
    expect(buildGuideInput(state).diplomacyUsed).toBe(false);
    state.outgoingTruceRequests.push({} as never);
    expect(buildGuideInput(state).diplomacyUsed).toBe(true);
  });
});

describe("Manufactory availability", () => {
  it("needs the Industrial Tooling Module installed on an active AFC, not just commissioned", () => {
    const afc = (status: string, modules: string[]) => ({ afc: { ownerId: ME, status, modules } as never });
    const scan = (tiles: Parameters<typeof map>[0]) => scanGuideTiles(map(tiles), ME, undefined).manufactoryInstalled;
    expect(scan([{ x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED", ...afc("active", []) }])).toBe(false);
    expect(scan([{ x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED", ...afc("inactive", ["trade"]) }])).toBe(false);
    expect(scan([{ x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED", ...afc("active", ["trade"]) }])).toBe(true);
  });
});

describe("rival House contact on chunk loads", () => {
  it("notices a rival revealed by a chunk load, which doesn't bump tilesRevision", async () => {
    resetGuideInputCacheForTests();
    const state = createInitialState();
    state.me = ME;
    expect(buildGuideInput(state).rivalHouseMet).toBe(false);
    state.tiles.set(tileKey(6, 5), { x: 6, y: 5, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED" } as Tile);
    state.chunkFullCount += 1;
    expect(buildGuideInput(state).rivalHouseMet).toBe(true);
  });
});

describe("a House that made contact first", () => {
  it("counts as met for the guide, as it does in Diplomacy, though none of its land is seen", () => {
    resetGuideInputCacheForTests();
    const state = createInitialState();
    state.me = ME;
    expect(buildGuideInput(state).rivalHouseMet).toBe(false);
    state.metPlayerIds.add("ai-3");
    expect(buildGuideInput(state).rivalHouseMet).toBe(true);
  });
});
