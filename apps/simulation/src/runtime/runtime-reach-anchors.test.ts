import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { gatherReachAnchors, isRelayBeaconBuildCompletion, newlyActivatedReachAnchors, newlyDeactivatedReachAnchors } from "./runtime-reach-anchors.js";
import { createEmptyPlayerRuntimeSummary } from "../player-runtime-summary.js";

// Regression coverage for the AFC-as-reach-anchor fix (Phase 6, docs/
// manifest-tree-mapping-plan.md): before this fix, a House whose only tile
// was its Automated Fabrication Complex projected zero reach (gatherReachAnchors
// keyed reach strictly off ownedTownTierByTile), so its very first SETTLE/
// EXPAND was rejected OUT_OF_REACH -- reachable only via a real town, which
// the AFC deliberately never has.

const afcTile = (overrides: Partial<DomainTileState> = {}): DomainTileState => ({
  x: 10,
  y: 12,
  terrain: "LAND",
  ownerId: "player-1",
  ownershipState: "SETTLED",
  afc: { ownerId: "player-1", status: "active" },
  ...overrides
});

describe("AFC reach anchors", () => {
  it("gatherReachAnchors projects a TOWN-kind anchor from an owned, settled AFC tile", () => {
    const summary = createEmptyPlayerRuntimeSummary();
    summary.ownedAfcTileKeys.add("10,12");
    const tiles = new Map<string, DomainTileState>([["10,12", afcTile()]]);

    const anchors = gatherReachAnchors({
      playerSummaries: new Map([["player-1", summary]]),
      tiles,
      activeRelayBeaconsByOwner: new Map(),
      docks: [],
      tileSettledAtByKey: new Map(),
      now: 1000
    });

    expect(anchors).toEqual([{ x: 10, y: 12, ownerId: "player-1", activatedAt: 1000, kind: "TOWN" }]);
  });

  it("does not project an anchor for an AFC tile that is not SETTLED", () => {
    const summary = createEmptyPlayerRuntimeSummary();
    summary.ownedAfcTileKeys.add("10,12");
    const tiles = new Map<string, DomainTileState>([["10,12", afcTile({ ownershipState: "FRONTIER" })]]);

    const anchors = gatherReachAnchors({
      playerSummaries: new Map([["player-1", summary]]),
      tiles,
      activeRelayBeaconsByOwner: new Map(),
      docks: [],
      tileSettledAtByKey: new Map(),
      now: 1000
    });

    expect(anchors).toEqual([]);
  });

  it("newlyActivatedReachAnchors fires a TOWN anchor when a tile gains an AFC", () => {
    const anchors = newlyActivatedReachAnchors(undefined, afcTile(), 2000);
    expect(anchors).toEqual([{ x: 10, y: 12, ownerId: "player-1", activatedAt: 2000, kind: "TOWN" }]);
  });

  it("newlyDeactivatedReachAnchors fires when an AFC-owning tile is unsettled", () => {
    const previous = afcTile();
    const downgraded: DomainTileState = { ...previous, ownershipState: "FRONTIER" };
    const anchors = newlyDeactivatedReachAnchors(previous, downgraded, 3000);
    expect(anchors).toEqual([{ x: 10, y: 12, ownerId: "player-1", activatedAt: 3000, kind: "TOWN" }]);
  });
});

// Regression: a barbarian that captured a player's town/dock/beacon used to
// become a live reach anchor for `barbarian-1` (barb tiles go SETTLED the
// instant they win and keep the structure), so a fresh spawn next to it lost
// every contested reach tile -- the AFC owner saw almost no reach around it.
// Barbarian land is environment: it holds no anchors.
describe("barbarian-owned tiles hold no reach anchors", () => {
  const barbTown = (overrides: Partial<DomainTileState> = {}): DomainTileState => ({
    x: 14,
    y: 12,
    terrain: "LAND",
    ownerId: "barbarian-1",
    ownershipState: "SETTLED",
    town: { name: "Captured", type: "FARMING", populationTier: "SETTLEMENT" },
    ...overrides
  });
  const gather = (overrides: Partial<Parameters<typeof gatherReachAnchors>[0]>) =>
    gatherReachAnchors({
      playerSummaries: new Map(),
      tiles: new Map(),
      activeRelayBeaconsByOwner: new Map(),
      docks: [],
      tileSettledAtByKey: new Map(),
      now: 1000,
      ...overrides
    });

  it("gatherReachAnchors skips a barbarian's town tiles but keeps a player's", () => {
    const barbSummary = createEmptyPlayerRuntimeSummary();
    barbSummary.ownedTownTierByTile.set("14,12", "SETTLEMENT");
    const playerSummary = createEmptyPlayerRuntimeSummary();
    playerSummary.ownedAfcTileKeys.add("10,12");
    const anchors = gather({
      playerSummaries: new Map([
        ["barbarian-1", barbSummary],
        ["player-1", playerSummary]
      ]),
      tiles: new Map([
        ["14,12", barbTown()],
        ["10,12", afcTile()]
      ])
    });
    expect(anchors.map((anchor) => anchor.ownerId)).toEqual(["player-1"]);
  });

  it("gatherReachAnchors skips barbarian-owned beacons and docks", () => {
    const tiles = new Map<string, DomainTileState>([
      ["20,20", { x: 20, y: 20, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" }],
      ["22,20", { x: 22, y: 20, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED", dockId: "dock-1" }]
    ]);
    const anchors = gather({
      tiles,
      activeRelayBeaconsByOwner: new Map([["barbarian-1", new Set(["20,20"])]]),
      docks: [{ dockId: "dock-1", tileKey: "22,20", pairedDockId: "dock-2", connectedDockIds: [] }]
    });
    expect(anchors).toEqual([]);
  });

  it("a barbarian capturing a player's town deactivates the player's anchor and activates none for the barbarian", () => {
    const owned: DomainTileState = { ...barbTown(), ownerId: "player-1", town: barbTown().town! };
    const captured = barbTown();
    expect(newlyActivatedReachAnchors(owned, captured, 4000)).toEqual([]);
    expect(newlyDeactivatedReachAnchors(owned, captured, 4000)).toEqual([
      { x: 14, y: 12, ownerId: "player-1", activatedAt: 4000, kind: "TOWN" }
    ]);
  });

  it("a player recapturing a barbarian-held town activates the player's anchor and reports no barbarian deactivation", () => {
    const heldByBarb = barbTown();
    const recaptured: DomainTileState = { ...heldByBarb, ownerId: "player-1" };
    expect(newlyActivatedReachAnchors(heldByBarb, recaptured, 5000)).toEqual([
      { x: 14, y: 12, ownerId: "player-1", activatedAt: 5000, kind: "TOWN" }
    ]);
    expect(newlyDeactivatedReachAnchors(heldByBarb, recaptured, 5000)).toEqual([]);
  });
});

// Siege batteries (and their Siege Tower / Dread Tower upgrades) are combat
// structures only: they must never hold reach. Before this, an active battery
// kept a rival's ground under its owner's border after every beacon around it
// had been destroyed.
describe("siege batteries hold no reach", () => {
  const siegeTile = (overrides: Partial<DomainTileState> = {}): DomainTileState => ({
    x: 30,
    y: 30,
    terrain: "LAND",
    ownerId: "player-1",
    ownershipState: "SETTLED",
    ...overrides
  });

  it.each(["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"] as const)("activating a settled %s grants no anchor", (variant) => {
    const building = siegeTile({ siegeBattery: { ownerId: "player-1", status: "under_construction", variant } });
    const active = siegeTile({ siegeBattery: { ownerId: "player-1", status: "active", variant } });
    expect(newlyActivatedReachAnchors(building, active, 1000)).toEqual([]);
    expect(newlyActivatedReachAnchors(siegeTile({ ownershipState: "FRONTIER", siegeBattery: active.siegeBattery! }), active, 1000)).toEqual([]);
  });

  it("losing an active siege battery reports no anchor deactivation", () => {
    const active = siegeTile({ siegeBattery: { ownerId: "player-1", status: "active" } });
    const captured: DomainTileState = { x: 30, y: 30, terrain: "LAND", ownerId: "player-2", ownershipState: "FRONTIER" };
    expect(newlyDeactivatedReachAnchors(active, captured, 2000)).toEqual([]);
  });
});

describe("isRelayBeaconBuildCompletion", () => {
  const beaconTile = (status: "under_construction" | "active" | "inactive", ownershipState: "SETTLED" | "FRONTIER" = "SETTLED"): DomainTileState => ({
    x: 5, y: 5, terrain: "LAND", ownerId: "player-1", ownershipState,
    economicStructure: { ownerId: "player-1", type: "RELAY_BEACON", status }
  } as DomainTileState);
  const bare: DomainTileState = { x: 5, y: 5, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" };

  it("is true for an instant build and for construction finishing", () => {
    expect(isRelayBeaconBuildCompletion(bare, beaconTile("active"))).toBe(true);
    expect(isRelayBeaconBuildCompletion(beaconTile("under_construction"), beaconTile("active"))).toBe(true);
  });

  it("is false for a re-enable, a re-settle, or a beacon that is not active", () => {
    expect(isRelayBeaconBuildCompletion(beaconTile("inactive"), beaconTile("active"))).toBe(false);
    expect(isRelayBeaconBuildCompletion(beaconTile("active", "FRONTIER"), beaconTile("active"))).toBe(false);
    expect(isRelayBeaconBuildCompletion(bare, beaconTile("under_construction"))).toBe(false);
  });
});

// Owner rule 2026-12-15: a garrisoned relic makes reach at dock radius, so it
// can be garrisoned (and then holds ground) outside its owner's reach.
describe("relic reach anchors", () => {
  const relicTile = (overrides: Partial<DomainTileState> = {}): DomainTileState => ({
    x: 40,
    y: 40,
    terrain: "LAND",
    ownerId: "player-1",
    ownershipState: "SETTLED",
    naturalWonder: { type: "WARPRESS", relicVersion: 1, remainingUses: 5 },
    ...overrides
  });
  const gather = (tile: DomainTileState): ReturnType<typeof gatherReachAnchors> => {
    const summary = createEmptyPlayerRuntimeSummary();
    summary.relicTileKeys = new Set(["40,40"]);
    return gatherReachAnchors({
      playerSummaries: new Map([["player-1", summary]]),
      tiles: new Map([["40,40", tile]]),
      activeRelayBeaconsByOwner: new Map(),
      docks: [],
      tileSettledAtByKey: new Map(),
      now: 1000
    });
  };

  it("gatherReachAnchors projects a DOCK-kind anchor from a garrisoned relic, guaranteeing its site", () => {
    expect(gather(relicTile())).toEqual([{ x: 40, y: 40, ownerId: "player-1", activatedAt: 1000, kind: "DOCK", guaranteedRadius: 1 }]);
  });

  it("projects nothing from a relic still on FRONTIER", () => {
    expect(gather(relicTile({ ownershipState: "FRONTIER" }))).toEqual([]);
  });

  it("fires on garrison and on loss", () => {
    const frontier = relicTile({ ownershipState: "FRONTIER" });
    expect(newlyActivatedReachAnchors(frontier, relicTile(), 2000)).toEqual([{ x: 40, y: 40, ownerId: "player-1", activatedAt: 2000, kind: "DOCK", guaranteedRadius: 1 }]);
    expect(newlyDeactivatedReachAnchors(relicTile(), frontier, 3000)).toEqual([{ x: 40, y: 40, ownerId: "player-1", activatedAt: 3000, kind: "DOCK" }]);
  });
});
