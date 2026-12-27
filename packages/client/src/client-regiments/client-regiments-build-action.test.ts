import { afterEach, describe, expect, it, vi } from "vitest";
import { REGIMENTS_MESSAGE_TYPE, type RegimentState } from "@border-empires/shared";
import { buildingActionCategory } from "../client-tile-menu-building-category/client-tile-menu-building-category.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";
import { TRAIN_REGIMENT_ACTION, regimentBuildActions, regimentBuildPlace } from "./client-regiments-build-action.js";

const NOW = 5_000_000;
const city = { x: 10, y: 10, ownerId: "me", ownershipState: "SETTLED", town: { populationTier: "CITY" as const } };
const afc = { x: 30, y: 30, ownerId: "me", afc: { ownerId: "me", status: "active" } };
const push = (regiments: RegimentState[], enabled = true) =>
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled, serverNow: NOW, regiments }, NOW);

afterEach(() => resetClientRegiments());

describe("Build ▸ Military ▸ Regiment", () => {
  it("is absent while regiments are off, and on tiles that can't base them", () => {
    expect(regimentBuildActions(city, { me: "me", manpower: 500 })).toEqual([]);
    push([], false);
    expect(regimentBuildActions(city, { me: "me", manpower: 500 })).toEqual([]);
    push([]);
    expect(regimentBuildActions({ ...city, ownerId: "rival" }, { me: "me", manpower: 500 })).toEqual([]);
    expect(regimentBuildActions({ x: 1, y: 1, ownerId: "me", ownershipState: "SETTLED" }, { me: "me", manpower: 500 })).toEqual([]);
  });

  it("is a Military row on your towns and AFCs, open while there's room even with one training (orders queue)", () => {
    push([{ id: "a", homeX: 10, homeY: 10, size: 100, status: "TRAINING", readyAt: NOW + 60_000 }]);
    const [row] = regimentBuildActions(city, { me: "me", manpower: 500 });
    expect(row).toMatchObject({ id: TRAIN_REGIMENT_ACTION, label: "Regiment", targetKey: "10,10" });
    expect(row?.disabled).toBeUndefined();
    expect(row && buildingActionCategory(row)).toBe("military");
    expect(regimentBuildActions(afc, { me: "me", manpower: 500 })[0]?.detail).toContain("0 of 6");
  });

  it("is greyed when full or short of manpower", () => {
    push([
      { id: "a", homeX: 10, homeY: 10, size: 100, status: "TRAINING", readyAt: NOW + 60_000 },
      { id: "b", homeX: 10, homeY: 10, size: 100, status: "STATIONED" }
    ]);
    expect(regimentBuildActions(city, { me: "me", manpower: 500 })[0]).toMatchObject({ disabled: true, disabledReason: "Town is full · 2 of 2" });
    expect(regimentBuildActions(afc, { me: "me", manpower: 50 })[0]).toMatchObject({ disabled: true, disabledReason: "Needs 100 manpower" });
  });

  it("Place sends TRAIN_REGIMENT for its tile and claims only its own action", () => {
    const send = vi.fn(() => true);
    expect(regimentBuildPlace(send, TRAIN_REGIMENT_ACTION, "30,30")).toBe(true);
    expect(send).toHaveBeenCalledWith({ type: "TRAIN_REGIMENT", x: 30, y: 30 }, expect.any(String));
    expect(regimentBuildPlace(send, "build_fortification", "30,30")).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  // Playtest 2026-12-27: a tap on the town's name can open a support tile, whose Military tab had no Regiment row.
  it("trains in the town from one of its support tiles", () => {
    push([]);
    const plot = { x: 11, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" };
    const tiles = new Map([["10,10", { ...city, terrain: "LAND" }], ["11,10", plot]]) as never;
    const [row] = regimentBuildActions(plot, { me: "me", manpower: 500, tiles });
    expect(row).toMatchObject({ targetKey: "10,10", detail: "0 of 2 here. Trains in the town (orders queue). Waiting here, it defends your garrisoned land within 3 tiles" });
    expect(regimentBuildActions({ ...plot, ownershipState: "FRONTIER" }, { me: "me", manpower: 500, tiles })).toEqual([]);
  });

  // Owner 2026-12-27: forts hold regiments equal to their manpower cost (a Fort: 3).
  it("trains on your forts, and says when a fort is full", () => {
    const fort = { x: 20, y: 20, ownerId: "me", ownershipState: "SETTLED", fort: { ownerId: "me", status: "active", variant: "FORT" as const } };
    push([]);
    expect(regimentBuildActions(fort, { me: "me", manpower: 500 })[0]).toMatchObject({ detail: expect.stringContaining("0 of 3 here. Trains in this fort") });
    push([0, 1, 2].map((i) => ({ id: `f${i}`, homeX: 20, homeY: 20, size: 100, status: "STATIONED" as const })));
    expect(regimentBuildActions(fort, { me: "me", manpower: 500 })[0]).toMatchObject({ disabled: true, disabledReason: "Fort is full · 3 of 3" });
    expect(regimentBuildActions({ ...fort, fort: { ...fort.fort, variant: "PALISADE" as const } }, { me: "me", manpower: 500 })).toEqual([]);
  });
});
