import { describe, expect, it } from "vitest";

import { createInitialState } from "../client-state/client-state.js";
import { beginCrystalTargeting } from "./client-crystal-targeting.js";
import type { CrystalTargetingAbility, Tile } from "../client-types.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

const depsWithFeed = (feed: string[], selected?: Tile) =>
  ({
    keyFor,
    parseKey: (k: string) => {
      const [x, y] = k.split(",").map(Number);
      return { x, y };
    },
    wrapX: (x: number) => x,
    wrapY: (y: number) => y,
    terrainAt: () => "LAND" as const,
    isTileOwnedByAlly: () => false,
    hostileObservatoryProtectingTile: () => undefined,
    abilityCooldownRemainingMs: () => 0,
    formatCooldownShort: () => "",
    pushFeed: (message: string) => {
      feed.push(message);
    },
    hideTileActionMenu: () => undefined,
    selectedTile: () => selected,
    renderHud: () => undefined
  }) as never;

const armWith = (
  ability: CrystalTargetingAbility,
  techIds: string[],
  selected?: Tile
): string[] => {
  const state = createInitialState();
  state.me = "me";
  state.techIds = techIds;
  state.strategicResources.CRYSTAL = 0;
  state.gold = 100_000;
  if (selected) state.tiles.set(keyFor(selected.x, selected.y), selected);
  const feed: string[] = [];
  beginCrystalTargeting(state, ability, depsWithFeed(feed, selected));
  return feed;
};

const ownedStructureTile = (type: string): Tile =>
  ({
    x: 4,
    y: 4,
    terrain: "LAND",
    ownerId: "me",
    ownershipState: "SETTLED",
    economicStructure: { ownerId: "me", type, status: "active" }
  }) as unknown as Tile;

/**
 * §5 (resource slots): FOOD/TITANIUM/CRYSTAL/UMBRITE stockpiles are never
 * credited any more (runtime-empire-storage.ts caps only GOLD/FOOD), so
 * a client-side CRYSTAL balance gate permanently blocks these abilities and
 * spams the feed on every click. Each case below fails before the gates were
 * removed — the ability must get past its balance check, not bail earlier on
 * a missing tech or an unselected origin structure.
 */
describe("crystal targeting cost gates", () => {
  const cases: Array<{ ability: CrystalTargetingAbility; techIds: string[]; selected?: Tile; gate: string }> = [
    { ability: "aether_bridge", techIds: ["navigation"], gate: "needs 30 CRYSTAL" },
    { ability: "siphon", techIds: ["logistics"], gate: "needs 15 CRYSTAL" },
    { ability: "aether_wall", techIds: ["harborcraft"], gate: "needs 25 CRYSTAL" },
    {
      ability: "sovereign_siege_engine_strike",
      techIds: [],
      selected: ownedStructureTile("SOVEREIGN_SIEGE_ENGINE"),
      gate: "needs 500 CRYSTAL"
    },
    {
      ability: "sky_dock_bombard",
      techIds: [],
      selected: ownedStructureTile("SKY_DOCK"),
      gate: "needs 1 CRYSTAL"
    }
  ];

  for (const { ability, techIds, selected, gate } of cases) {
    it(`arms ${ability} with a zero CRYSTAL stockpile`, () => {
      const feed = armWith(ability, techIds, selected);

      expect(feed.filter((line) => line.includes("CRYSTAL"))).toEqual([]);
      expect(feed.some((line) => line.includes(gate))).toBe(false);
    });
  }

  // Worldbreaker Shot is free since 2026-12-17 (24h cooldown instead of 1,000 coin).
  it("arms Worldbreaker Shot with an empty treasury", () => {
    const state = createInitialState();
    state.me = "me";
    state.strategicResources.CRYSTAL = 0;
    state.gold = 0;
    const selected = ownedStructureTile("SOVEREIGN_SIEGE_ENGINE");
    state.tiles.set(keyFor(selected.x, selected.y), selected);
    const feed: string[] = [];

    beginCrystalTargeting(state, "sovereign_siege_engine_strike", depsWithFeed(feed, selected));

    expect(feed.filter((line) => line.includes("coin"))).toEqual([]);
  });

  // Regression: the engine's saved 24h cooldown (bombardCooldownUntil) blocks the shot after a reload clears the in-memory one.
  it("refuses Worldbreaker Shot while the engine's saved cooldown runs", () => {
    const state = createInitialState();
    state.me = "me";
    const selected = ownedStructureTile("SOVEREIGN_SIEGE_ENGINE");
    selected.economicStructure = { ...selected.economicStructure!, bombardCooldownUntil: Date.now() + 3_600_000 };
    state.tiles.set(keyFor(selected.x, selected.y), selected);
    const feed: string[] = [];
    beginCrystalTargeting(state, "sovereign_siege_engine_strike", depsWithFeed(feed, selected));
    expect(feed.some((line) => line.startsWith("Sovereign Siege Engine cooling down"))).toBe(true);
    expect(state.crystalTargeting.active).toBe(false);
  });

  // Regression: the warning named a non-existent "Aether Bridge" Manifest instead of the unlocking catalog entry.
  it("names the unlocking Manifest from the catalog when Aether Bridge is locked", () => {
    const state = createInitialState();
    state.me = "me";
    state.techIds = [];
    state.techCatalog = [{ id: "navigation", name: "Tideway Lattice Module" } as never];
    const feed: string[] = [];
    beginCrystalTargeting(state, "aether_bridge", depsWithFeed(feed));
    expect(feed).toContain("Aether Bridge requires the Tideway Lattice Module Manifest.");
  });
});
