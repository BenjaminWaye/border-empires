import { describe, expect, it } from "vitest";

import type { AutomationPlannerTile } from "../automation-command-planner-types.js";
import { planAutomationCommand } from "../automation-command-planner.js";
import { foodSlotReliefFromPlannerInput } from "../food-slot-relief.js";
import { mergePlannerTileDelta } from "../planner-tile-delta-merge.js";
import { toPlannerTileView } from "../planner-world-view-slice.js";
import { choosePalisadeRemoval, PALISADE_REMOVAL_CLEARANCE, type PalisadeRemovalOptions } from "./palisade-removal.js";

const AI = "ai-1";
type Overrides = Partial<AutomationPlannerTile>;
const PALISADE = { ownerId: AI, status: "active", variant: "PALISADE" } as const;

/** A block of AI land around (20,20), wide enough that every Palisade below has known surroundings. */
const world = (changes: Record<string, Overrides>) => {
  const tiles: AutomationPlannerTile[] = [];
  for (let x = 10; x <= 30; x += 1) {
    for (let y = 10; y <= 30; y += 1) tiles.push({ x, y, terrain: "LAND", ownerId: AI, ownershipState: "SETTLED", ...changes[`${x},${y}`] });
  }
  return { owned: tiles.filter((tile) => tile.ownerId === AI), byKey: new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile])) };
};
const choose = (changes: Record<string, Overrides>, options: Partial<PalisadeRemovalOptions> = {}) => {
  const { owned, byKey } = world(changes);
  return choosePalisadeRemoval(owned, AI, byKey, { developmentSlotFree: true, ...options });
};

describe("choosePalisadeRemoval", () => {
  it("picks a Palisade the front has left behind", () => {
    expect(choose({ "20,20": { fort: PALISADE } })).toEqual({ kind: "remove", x: 20, y: 20 });
  });

  it("keeps one with another House, at peace or not, or Insurgents within the clearance", () => {
    const near = 20 + PALISADE_REMOVAL_CLEARANCE;
    expect(choose({ "20,20": { fort: PALISADE }, [`${near},20`]: { ownerId: "ai-2" } })).toBeUndefined();
    expect(choose({ "20,20": { fort: PALISADE }, [`${near},20`]: { ownerId: "barbarian-1" } })).toBeUndefined();
    expect(choose({ "20,20": { fort: PALISADE }, [`${near + 1},20`]: { ownerId: "ai-2" } })).toEqual({ kind: "remove", x: 20, y: 20 });
  });

  it("keeps one whose surroundings it can't see", () => {
    expect(choose({ "10,20": { fort: PALISADE } })).toBeUndefined();
  });

  it("keeps the guard on towns, docks and the AFC, and never touches a Fort", () => {
    expect(choose({ "20,20": { fort: PALISADE, town: { populationTier: "TOWN" } } })).toBeUndefined();
    expect(choose({ "20,20": { fort: PALISADE, dockId: "dock-1" } })).toBeUndefined();
    expect(choose({ "20,20": { fort: PALISADE, afc: { ownerId: AI } } as Overrides })).toBeUndefined();
    expect(choose({ "20,20": { fort: { ...PALISADE, variant: "FORT" } } })).toBeUndefined();
  });

  it("takes down one at a time", () => {
    expect(choose({ "18,18": { fort: PALISADE }, "20,20": { fort: { ...PALISADE, status: "removing" } } })).toEqual({ kind: "removing" });
  });

  it("waits for a development slot, and passes over one the simulation just refused", () => {
    expect(choose({ "20,20": { fort: PALISADE } }, { developmentSlotFree: false })).toEqual({ kind: "no_development_slot" });
    const blockedActionKeys = new Map([["REMOVE_STRUCTURE:18,18", "STRUCTURE_REMOVE_INVALID"]]);
    expect(choose({ "18,18": { fort: PALISADE }, "20,20": { fort: PALISADE } }, { blockedActionKeys })).toEqual({ kind: "remove", x: 20, y: 20 });
  });
});

describe("FOOD relief with a stale Palisade", () => {
  const factory: Overrides = { economicStructure: { ownerId: AI, type: "MANUFACTORY", status: "active" } };
  const relief = (changes: Record<string, Overrides>, supply: number, demand: number, developmentSlotFree = true) => {
    const { owned, byKey } = world(changes);
    return foodSlotReliefFromPlannerInput(owned, AI, undefined, byKey, supply, demand, false, 0, 0, undefined, undefined, { developmentSlotFree }).reliefTarget;
  };

  // Regression: relief switched off Manufactories while stale Palisades kept their FOOD slots.
  it("removes it instead of switching off a working Manufactory", () => {
    expect(relief({ "20,20": { fort: PALISADE }, "12,12": factory }, 5, 6)).toEqual({ x: 20, y: 20, kind: "remove_palisade" });
  });

  it("removes it at exactly full too, as it costs nothing in use", () => {
    expect(relief({ "20,20": { fort: PALISADE } }, 6, 6)).toEqual({ x: 20, y: 20, kind: "remove_palisade" });
    expect(relief({ "20,20": { fort: PALISADE } }, 7, 6)).toBeUndefined();
  });

  it("switches nothing off while one is coming down", () => {
    expect(relief({ "20,20": { fort: { ...PALISADE, status: "removing" } }, "12,12": factory }, 5, 6)).toBeUndefined();
  });

  // Regression: waiting for a slot here could go on for hours while the AI starved.
  it("switches a building off in a real deficit when every development slot is busy, but abandons no town", () => {
    expect(relief({ "20,20": { fort: PALISADE }, "12,12": factory }, 5, 6, false)).toEqual({ x: 12, y: 12, kind: "disable" });
    const town: Overrides = { town: { populationTier: "TOWN" } };
    expect(relief({ "12,12": town, "14,14": town }, 5, 6, false)?.kind).toBe("abandon_town");
    expect(relief({ "20,20": { fort: PALISADE }, "12,12": town, "14,14": town }, 5, 6, false)).toBeUndefined();
  });

  it("goes on at one free slot while a switched-off Manufactory waits for a second", () => {
    const off: Overrides = { economicStructure: { ownerId: AI, type: "MANUFACTORY", status: "inactive", inactiveReason: "manual" } };
    expect(relief({ "20,20": { fort: PALISADE }, "12,12": off }, 7, 6)).toEqual({ x: 20, y: 20, kind: "remove_palisade" });
    expect(relief({ "20,20": { fort: PALISADE }, "12,12": off }, 8, 6)).toBeUndefined();
    const beaconOff: Overrides = { economicStructure: { ownerId: AI, type: "RELAY_BEACON", status: "inactive", inactiveReason: "manual" } };
    const { owned, byKey } = world({ "20,20": { fort: PALISADE }, "12,12": beaconOff });
    expect(foodSlotReliefFromPlannerInput(owned, AI, undefined, byKey, 7, 6, false, 9, 0, undefined, undefined, { developmentSlotFree: true }).reliefTarget?.kind).toBe("remove_palisade");
  });
});

describe("planAutomationCommand with a stale Palisade", () => {
  // A 5x5 holding with only the planner's radius-2 view around it, and FOOD full.
  const plan = (overrides: { sessionPrefix?: "ai-runtime" | "system-runtime"; blocked?: boolean } = {}) => {
    const tiles: AutomationPlannerTile[] = [];
    for (let x = 18; x <= 26; x += 1) {
      for (let y = 18; y <= 26; y += 1) {
        const own = x >= 20 && x <= 24 && y >= 20 && y <= 24;
        tiles.push({ x, y, terrain: own ? "LAND" : "SEA", ...(own ? { ownerId: AI, ownershipState: "SETTLED" } : {}), ...(x === 20 && y === 22 ? { fort: PALISADE } : {}) });
      }
    }
    return planAutomationCommand({
      playerId: AI, points: 0, manpower: 0, settledTileCount: 25, townCount: 0, incomePerMinute: 0,
      hasActiveLock: false, activeDevelopmentProcessCount: 0, frontierTiles: [],
      ownedTiles: tiles.filter((tile) => tile.ownerId === AI), tilesByKey: new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile])),
      slotSupplyByResource: { FOOD: 6 }, slotDemandByResource: { FOOD: 6 },
      ...(overrides.blocked ? { blockedActionKeys: new Map([["REMOVE_STRUCTURE:20,22", "STRUCTURE_REMOVE_INVALID"]]) } : {}),
      clientSeq: 1, issuedAt: 1000, sessionPrefix: overrides.sessionPrefix ?? "ai-runtime"
    });
  };

  it("removes it, on a coast at the edge of the planner's view too", () => {
    expect(plan().command).toMatchObject({ type: "REMOVE_STRUCTURE", payloadJson: JSON.stringify({ x: 20, y: 22 }) });
  });

  it("leaves it when the simulation just refused, and for a player who isn't an AI House", () => {
    expect(plan({ blocked: true }).command?.type).not.toBe("REMOVE_STRUCTURE");
    expect(plan({ sessionPrefix: "system-runtime" }).command?.type).not.toBe("REMOVE_STRUCTURE");
  });
});

describe("planner tile view", () => {
  it("carries the fort's variant, so a Palisade can be told from a Fort", () => {
    const view = toPlannerTileView({ x: 1, y: 1, terrain: "LAND", ownerId: AI, fort: { ownerId: AI, status: "active", variant: "PALISADE" } });
    expect(view.fort).toEqual(PALISADE);
  });

  // Regression: live tile updates dropped the variant, so a Palisade built after the worker started was never recognised.
  it("keeps the variant through a live tile update", () => {
    const merged = mergePlannerTileDelta({ x: 1, y: 1, terrain: "LAND" }, { x: 1, y: 1, fortJson: JSON.stringify({ ...PALISADE, status: "removing" }) });
    expect(merged?.fort).toEqual({ ...PALISADE, status: "removing" });
  });
});
