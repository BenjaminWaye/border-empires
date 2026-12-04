import { describe, expect, it } from "vitest";
import { foundsCamp, isPlanetaryDefenseCampTile, planetaryDefenseCaptureFields, releasedPlanetaryDefenseTile, withPlanetaryDefenseChangeStates } from "./camp-rules.js";

const town = { type: "FARMING" as const, populationTier: "TOWN" as const };

describe("Planetary Defense camp rules", () => {
  it("plain ground taken by a camp becomes that camp's frontier", () => {
    expect(planetaryDefenseCaptureFields({ sourceCampId: "4,4" })).toEqual({ ownershipState: "FRONTIER", campId: "4,4" });
  });

  it("a town or dock only counts for boot conversion, never for a capture", () => {
    expect(foundsCamp({ town })).toBe(true);
    expect(foundsCamp({ dockId: "d1" })).toBe(true);
    expect(foundsCamp({})).toBe(false);
  });

  it("a camp tile is a SETTLED Planetary Defense tile that is its own camp", () => {
    expect(isPlanetaryDefenseCampTile("5,5", { ownerId: "barbarian-1", ownershipState: "SETTLED", campId: "5,5" })).toBe(true);
    expect(isPlanetaryDefenseCampTile("5,5", { ownerId: "barbarian-1", ownershipState: "FRONTIER", campId: "5,5" })).toBe(false);
    expect(isPlanetaryDefenseCampTile("5,5", { ownerId: "barbarian-1", ownershipState: "SETTLED", campId: "4,4" })).toBe(false);
    expect(isPlanetaryDefenseCampTile("5,5", { ownerId: "player-1", ownershipState: "SETTLED", campId: "5,5" })).toBe(false);
  });

  it("releasing a camp tile keeps world features and drops owner, state and camp", () => {
    const released = releasedPlanetaryDefenseTile({
      x: 5,
      y: 5,
      terrain: "LAND",
      resource: "FARM",
      town,
      ownerId: "barbarian-1",
      ownershipState: "SETTLED",
      campId: "5,5"
    });
    expect(released).toEqual({ x: 5, y: 5, terrain: "LAND", resource: "FARM", town });
  });

  it("reports every Planetary Defense capture in a fight as frontier, leaving House changes alone", () => {
    // A lock saved before 2026-12-04 may carry SETTLED for a town it expected to found a camp on.
    const started = [{ x: 5, y: 5, ownerId: "barbarian-1", ownershipState: "SETTLED" as const }, { x: 6, y: 6, ownerId: "player-1", ownershipState: "FRONTIER" as const }];
    expect(withPlanetaryDefenseChangeStates(started)).toEqual([
      { x: 5, y: 5, ownerId: "barbarian-1", ownershipState: "FRONTIER" },
      { x: 6, y: 6, ownerId: "player-1", ownershipState: "FRONTIER" }
    ]);
  });
});
