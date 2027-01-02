import { describe, expect, it } from "vitest";
import { regimentFortCapacity, regimentHomeAt, type RegimentHomeTile } from "./regiments.js";

const fortTile = (fort: RegimentHomeTile["fort"], extra: Partial<RegimentHomeTile> = {}): RegimentHomeTile =>
  ({ ownerId: "me", ownershipState: "SETTLED", fort, ...extra });

// Owner 2026-12-27: a fort holds regiments equal to its manpower cost.
describe("forts hold regiments", () => {
  it("holds its manpower cost in whole regiments: Fort 3, Titanium 4, Thunder 9, Palisade none", () => {
    expect(regimentFortCapacity("FORT")).toBe(3);
    expect(regimentFortCapacity("TITANIUM_BASTION")).toBe(4);
    expect(regimentFortCapacity("THUNDER_BASTION")).toBe(9);
    expect(regimentFortCapacity("PALISADE")).toBe(0);
    expect(regimentHomeAt(fortTile({ ownerId: "me", status: "active", variant: "FORT" }), "me")).toEqual({ kind: "fort", capacity: 3, active: true });
    expect(regimentHomeAt(fortTile({ ownerId: "me", status: "active", variant: "PALISADE" }), "me")).toBeUndefined();
  });

  it("adds a fort's places to the town it stands on", () => {
    const town = fortTile({ ownerId: "me", status: "active", variant: "FORT" }, { town: { populationTier: "TOWN" } });
    const bare = regimentHomeAt({ ...town, fort: undefined }, "me")?.capacity ?? 0;
    expect(regimentHomeAt(town, "me")).toEqual({ kind: "town", capacity: bare + 3, active: true });
  });

  it("keeps its regiments on frontier land but trains none there, where one attack takes it", () => {
    const frontier = fortTile({ ownerId: "me", status: "active", variant: "FORT" }, { ownershipState: "FRONTIER" });
    expect(regimentHomeAt(frontier, "me")).toEqual({ kind: "fort", capacity: 3, active: false });
  });

  it("is no home while first being built or for another House, and keeps the old tier's places while upgrading", () => {
    expect(regimentHomeAt(fortTile({ ownerId: "me", status: "under_construction", variant: "FORT" }), "me")).toBeUndefined();
    expect(regimentHomeAt(fortTile({ ownerId: "rival", status: "active", variant: "FORT" }), "me")).toBeUndefined();
    expect(regimentHomeAt(fortTile({ ownerId: "me", status: "under_construction", variant: "TITANIUM_BASTION", upgradingFrom: "FORT" }), "me")?.capacity).toBe(3);
  });
});
