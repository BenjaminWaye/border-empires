import { describe, expect, it } from "vitest";

import type { AutomationPlannerTile } from "../automation-command-planner-types.js";
import { foodSlotReliefFromPlannerInput } from "../food-slot-relief.js";
import { toPlannerTileView } from "../planner-world-view-slice.js";
import { choosePalisadeRemoval, PALISADE_REMOVAL_CLEARANCE } from "./palisade-removal.js";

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
const choose = (changes: Record<string, Overrides>) => {
  const { owned, byKey } = world(changes);
  return choosePalisadeRemoval(owned, AI, byKey);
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
});

describe("FOOD relief with a stale Palisade", () => {
  const factory: Overrides = { economicStructure: { ownerId: AI, type: "MANUFACTORY", status: "active" } };
  const relief = (changes: Record<string, Overrides>, supply: number, demand: number, canRemove = true) => {
    const { owned, byKey } = world(changes);
    return foodSlotReliefFromPlannerInput(owned, AI, undefined, byKey, supply, demand, false, 0, 0, undefined, undefined, canRemove).reliefTarget;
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

  it("falls back to the Manufactory when no removal can start", () => {
    expect(relief({ "20,20": { fort: PALISADE }, "12,12": factory }, 5, 6, false)).toEqual({ x: 12, y: 12, kind: "disable" });
  });
});

describe("planner tile view", () => {
  it("carries the fort's variant, so a Palisade can be told from a Fort", () => {
    const view = toPlannerTileView({ x: 1, y: 1, terrain: "LAND", ownerId: AI, fort: { ownerId: AI, status: "active", variant: "PALISADE" } });
    expect(view.fort).toEqual(PALISADE);
  });
});
