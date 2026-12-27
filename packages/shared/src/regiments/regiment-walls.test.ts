import { describe, expect, it } from "vitest";
import { buildFrontierCombatPreview } from "../frontier-combat/frontier-combat.js";

// Owner 2026-12-27: with regiments on, forts are bases: one wall for every tier, and siege engines break walls only.
const edge = (target: object, modifiers: object = {}, regimentWalls = true): number => {
  const preview = buildFrontierCombatPreview({ terrain: "LAND", ownershipState: "SETTLED", ...target } as never, { regimentWalls, ...modifiers });
  return preview.atkEff / preview.defEff;
};
const open = edge({});

describe("walls with regiments on", () => {
  it("gives every fort tier the same x2 wall, and a Palisade its own x1.35", () => {
    for (const fortVariant of ["FORT", "TITANIUM_BASTION", "THUNDER_BASTION"]) expect(open / edge({ fortVariant })).toBeCloseTo(2, 5);
    expect(open / edge({ fortVariant: "PALISADE" })).toBeCloseTo(1.35, 5);
  });

  it("takes a wall down to x1.6, x1.4 and x1.2 with a Siege Battery, Siege Tower and Dread Tower", () => {
    for (const [attackerOutpostMult, left] of [[1.6, 1.6], [1.8, 1.4], [2, 1.2]] as const)
      expect(open / edge({ fortVariant: "THUNDER_BASTION" }, { attackerOutpostMult })).toBeCloseTo(left, 5);
  });

  it("gives siege engines nothing against land and towns without walls", () => {
    expect(edge({}, { attackerOutpostMult: 2 })).toBeCloseTo(open, 5);
    expect(edge({ townType: "MARKET" }, { attackerOutpostMult: 2 })).toBeCloseTo(edge({ townType: "MARKET" }), 5);
  });

  it("covers the land around any fort with a third of its wall, which siege engines break too", () => {
    for (const fortPerimeterVariant of ["FORT", "THUNDER_BASTION"]) expect(open / edge({ fortPerimeterVariant })).toBeCloseTo(4 / 3, 5);
    expect(open / edge({ fortPerimeterVariant: "FORT" }, { attackerOutpostMult: 2 })).toBeCloseTo(1 + 0.2 / 3, 5);
  });

  it("names the wall and the engine in the breakdown", () => {
    const preview = buildFrontierCombatPreview({ terrain: "LAND", ownershipState: "SETTLED", fortVariant: "FORT" } as never, { regimentWalls: true, attackerOutpostMult: 2 });
    expect(preview.defender.battle).toContainEqual({ label: "Fort (FORT)", mult: 2 });
    expect(preview.attacker.battle.map((entry) => entry.label)).toEqual(["Siege engine vs walls"]);
  });

  it("changes nothing while regiments are off", () => {
    const off = edge({}, {}, false);
    expect(off / edge({ fortVariant: "THUNDER_BASTION" }, {}, false)).toBeCloseTo(6.5, 5);
    expect(edge({}, { attackerOutpostMult: 2 }, false) / off).toBeCloseTo(2, 5);
  });
});
