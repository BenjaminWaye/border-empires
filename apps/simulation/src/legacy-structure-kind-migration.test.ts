import { describe, expect, it } from "vitest";

import { fortPerimeterSourceVariant } from "@border-empires/shared";

import { migrateLegacyFortVariants, migrateLegacyPalisades, migrateLegacyStructureKinds } from "./legacy-structure-kind-migration.js";
import type { RecoveredSimulationState } from "./event-recovery/event-recovery.js";

type Tile = RecoveredSimulationState["tiles"][number];

const tile = (overrides: Partial<Tile> = {}): Tile => ({
  x: 0,
  y: 0,
  terrain: "LAND",
  ...overrides
});

describe("migrateLegacyStructureKinds", () => {
  it("drops removed QUARTERMASTERS_OFFICE structures from their tiles", () => {
    const tiles = [
      tile({
        ownerId: "player-1",
        economicStructure: { ownerId: "player-1", type: "QUARTERMASTERS_OFFICE" as never, status: "active" }
      })
    ];

    const migrated = migrateLegacyStructureKinds(tiles);

    expect(migrated).toBe(1);
    expect(tiles[0]!.economicStructure).toBeUndefined();
    expect(tiles[0]!.ownerId).toBe("player-1");
  });

  it("rewrites tile.economicStructure.type LIGHT_OUTPOST to RELAY_BEACON", () => {
    const tiles = [
      tile({
        economicStructure: { ownerId: "player-1", type: "LIGHT_OUTPOST" as never, status: "active" }
      })
    ];

    const migrated = migrateLegacyStructureKinds(tiles);

    expect(migrated).toBe(1);
    expect(tiles[0]!.economicStructure).toEqual({ ownerId: "player-1", type: "RELAY_BEACON", status: "active" });
  });

  it("rewrites tile.economicStructure.type MARKET to MANUFACTORY", () => {
    const tiles = [
      tile({
        economicStructure: { ownerId: "player-1", type: "MARKET" as never, status: "active" }
      })
    ];

    const migrated = migrateLegacyStructureKinds(tiles);

    expect(migrated).toBe(1);
    expect(tiles[0]!.economicStructure).toEqual({ ownerId: "player-1", type: "MANUFACTORY", status: "active" });
  });

  it("rewrites tile.economicStructure.type SEED_INCUBATION_ENGINE to INCUBATION_ENGINE", () => {
    const tiles = [
      tile({
        economicStructure: { ownerId: "player-1", type: "SEED_INCUBATION_ENGINE" as never, status: "active" }
      })
    ];

    const migrated = migrateLegacyStructureKinds(tiles);

    expect(migrated).toBe(1);
    expect(tiles[0]!.economicStructure).toEqual({ ownerId: "player-1", type: "INCUBATION_ENGINE", status: "active" });
  });

  it("preserves the rest of the economicStructure fields", () => {
    const tiles = [
      tile({
        economicStructure: {
          ownerId: "player-2",
          type: "LIGHT_OUTPOST" as never,
          status: "under_construction",
          completesAt: 12_345,
          activatedAt: 1_000
        }
      })
    ];

    migrateLegacyStructureKinds(tiles);

    expect(tiles[0]!.economicStructure).toEqual({
      ownerId: "player-2",
      type: "RELAY_BEACON",
      status: "under_construction",
      completesAt: 12_345,
      activatedAt: 1_000
    });
  });

  it("leaves already-migrated and unaffected tiles untouched", () => {
    const relayTile = tile({ economicStructure: { ownerId: "player-1", type: "RELAY_BEACON", status: "active" } });
    const manufactoryTile = tile({ economicStructure: { ownerId: "player-1", type: "MANUFACTORY", status: "active" } });
    const emptyTile = tile();
    const tiles = [relayTile, manufactoryTile, emptyTile];

    const migrated = migrateLegacyStructureKinds(tiles);

    expect(migrated).toBe(0);
    expect(tiles).toEqual([relayTile, manufactoryTile, emptyTile]);
  });

  it("is idempotent — a second pass over already-migrated tiles is a no-op", () => {
    const tiles = [tile({ economicStructure: { ownerId: "player-1", type: "LIGHT_OUTPOST" as never, status: "active" } })];

    migrateLegacyStructureKinds(tiles);
    const secondPass = migrateLegacyStructureKinds(tiles);

    expect(secondPass).toBe(0);
  });

  it("migrates only the affected tiles across a mixed batch", () => {
    const tiles = [
      tile({ x: 1, economicStructure: { ownerId: "player-1", type: "LIGHT_OUTPOST" as never, status: "active" } }),
      tile({ x: 2, economicStructure: { ownerId: "player-1", type: "RELAY_BEACON", status: "active" } }),
      tile({ x: 3, economicStructure: { ownerId: "player-1", type: "LIGHT_OUTPOST" as never, status: "inactive" } }),
      tile({ x: 4 })
    ];

    const migrated = migrateLegacyStructureKinds(tiles);

    expect(migrated).toBe(2);
    expect(tiles[0]!.economicStructure!.type).toBe("RELAY_BEACON");
    expect(tiles[2]!.economicStructure!.type).toBe("RELAY_BEACON");
  });
});

describe("migrateLegacyPalisades", () => {
  it("moves a Palisade out of economicStructure into the fort slot", () => {
    const tiles = [
      tile({ economicStructure: { ownerId: "player-1", type: "PALISADE", status: "active", activatedAt: 500, disabledUntil: 900 } })
    ];

    const result = migrateLegacyPalisades(tiles);

    expect(result).toEqual({ moved: 1, mergedIntoUpgrade: 0, droppedUnderFort: 0, reactivated: 0 });
    expect(tiles[0]!.economicStructure).toBeUndefined();
    expect(tiles[0]!.fort).toEqual({ ownerId: "player-1", variant: "PALISADE", status: "active", activatedAt: 500, disabledUntil: 900 });
  });

  it("carries construction and removal timers over", () => {
    const tiles = [
      tile({ x: 1, economicStructure: { ownerId: "player-1", type: "PALISADE", status: "under_construction", completesAt: 7_000 } }),
      tile({ x: 2, economicStructure: { ownerId: "player-1", type: "PALISADE", status: "removing", previousStatus: "inactive", completesAt: 8_000 } })
    ];

    migrateLegacyPalisades(tiles);

    expect(tiles[0]!.fort).toEqual({ ownerId: "player-1", variant: "PALISADE", status: "under_construction", completesAt: 7_000 });
    expect(tiles[1]!.fort).toEqual({ ownerId: "player-1", variant: "PALISADE", status: "removing", previousStatus: "active", completesAt: 8_000 });
  });

  it("reactivates a manually-deactivated Palisade (forts have no inactive state)", () => {
    const tiles = [tile({ economicStructure: { ownerId: "player-1", type: "PALISADE", status: "inactive", inactiveReason: "manual" } })];

    const result = migrateLegacyPalisades(tiles);

    expect(result.reactivated).toBe(1);
    expect(tiles[0]!.fort).toEqual({ ownerId: "player-1", variant: "PALISADE", status: "active" });
  });

  it("folds a Palisade under an in-flight Fort upgrade into upgradingFrom so it keeps defending", () => {
    const tiles = [
      tile({
        fort: { ownerId: "player-1", status: "under_construction", variant: "FORT", completesAt: 9_000 },
        economicStructure: { ownerId: "player-1", type: "PALISADE", status: "active" }
      })
    ];

    const result = migrateLegacyPalisades(tiles);

    expect(result).toEqual({ moved: 0, mergedIntoUpgrade: 1, droppedUnderFort: 0, reactivated: 0 });
    expect(tiles[0]!.economicStructure).toBeUndefined();
    expect(tiles[0]!.fort).toEqual({ ownerId: "player-1", status: "under_construction", variant: "FORT", completesAt: 9_000, upgradingFrom: "PALISADE" });
  });

  it("drops a Palisade that sits under a standing fort", () => {
    const tiles = [
      tile({
        fort: { ownerId: "player-1", status: "active", variant: "FORT" },
        economicStructure: { ownerId: "player-1", type: "PALISADE", status: "active" }
      })
    ];

    const result = migrateLegacyPalisades(tiles);

    expect(result.droppedUnderFort).toBe(1);
    expect(tiles[0]!.economicStructure).toBeUndefined();
    expect(tiles[0]!.fort).toEqual({ ownerId: "player-1", status: "active", variant: "FORT" });
  });

  it("leaves Relay Beacons and other economic structures alone, and is idempotent", () => {
    const beacon = tile({ x: 1, economicStructure: { ownerId: "player-1", type: "RELAY_BEACON", status: "active" } });
    const palisade = tile({ x: 2, economicStructure: { ownerId: "player-1", type: "PALISADE", status: "active" } });
    const tiles = [beacon, palisade];

    migrateLegacyPalisades(tiles);
    const secondPass = migrateLegacyPalisades(tiles);

    expect(tiles[0]!.economicStructure).toEqual({ ownerId: "player-1", type: "RELAY_BEACON", status: "active" });
    expect(secondPass).toEqual({ moved: 0, mergedIntoUpgrade: 0, droppedUnderFort: 0, reactivated: 0 });
  });
});

describe("migrateLegacyFortVariants", () => {
  it("rewrites the pre-rename IRON_BASTION fort variant to TITANIUM_BASTION", () => {
    const tiles = [
      tile({ ownerId: "ai-5", fort: { ownerId: "ai-5", status: "active", variant: "IRON_BASTION" as never } }),
      tile({ ownerId: "ai-5", fort: { ownerId: "ai-5", status: "under_construction", variant: "THUNDER_BASTION", upgradingFrom: "IRON_BASTION" as never } }),
      tile({ ownerId: "ai-5", fort: { ownerId: "ai-5", status: "active", variant: "FORT" } })
    ];

    const migrated = migrateLegacyFortVariants(tiles);

    expect(migrated).toBe(2);
    expect(tiles[0]!.fort?.variant).toBe("TITANIUM_BASTION");
    expect(tiles[1]!.fort?.variant).toBe("THUNDER_BASTION");
    expect(tiles[1]!.fort?.upgradingFrom).toBe("TITANIUM_BASTION");
    expect(tiles[2]!.fort?.variant).toBe("FORT");
    expect(migrateLegacyFortVariants(tiles)).toBe(0);
  });

  it("lets the fort perimeter scan run on a migrated IRON_BASTION tile", () => {
    const fortTile = tile({ x: 5, y: 5, ownerId: "ai-5", fort: { ownerId: "ai-5", status: "active", variant: "IRON_BASTION" as never } });
    migrateLegacyFortVariants([fortTile]);
    const lookup = (x: number, y: number) => (x === 5 && y === 5 ? fortTile : undefined);
    expect(fortPerimeterSourceVariant("ai-5", 6, 6, lookup, 0)).toBe("TITANIUM_BASTION");
  });
});
