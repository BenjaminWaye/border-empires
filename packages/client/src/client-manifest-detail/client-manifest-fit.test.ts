import { structureBuildManpowerCost } from "@border-empires/shared";
import { describe, expect, it } from "vitest";
import type { TechInfo, Tile } from "../client-types.js";
import { CLUE_NEARBY_RADIUS, hasProspectClueNearTerritory, manifestFit, type ManifestFitInput } from "./client-manifest-fit.js";

const slots = (values: Partial<Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>> = {}) => ({ FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0, ...values });

const input = (overrides: Partial<ManifestFitInput> = {}): ManifestFitInput => ({
  manpower: 0,
  hasBuildSite: () => true,
  ownsFish: false,
  resourceSlots: { supply: slots(), demand: slots() },
  clueNearTerritory: () => false,
  surveyReportFor: () => undefined,
  ...overrides
});

const tech = (effects: Record<string, unknown>): TechInfo => ({
  id: "t",
  tier: 1,
  name: "T",
  description: "",
  mods: {},
  effects,
  requirements: { gold: 0, resources: {} }
});

const owned = (x: number, y: number): Tile => ({ x, y, terrain: "LAND", ownerId: "me" });
const clue = (x: number, y: number): Tile => ({ x, y, terrain: "LAND", prospectSignature: "FERROUS_DUST" });

describe("hasProspectClueNearTerritory", () => {
  it("finds a clue within the radius of your land, and only within it", () => {
    expect(hasProspectClueNearTerritory([owned(50, 50), clue(50, 50 - CLUE_NEARBY_RADIUS)], "me", "FERROUS_DUST")).toBe(true);
    expect(hasProspectClueNearTerritory([owned(50, 50), clue(50, 50 - CLUE_NEARBY_RADIUS - 1)], "me", "FERROUS_DUST")).toBe(false);
  });

  it("ignores clues of another resource and returns false without land", () => {
    expect(hasProspectClueNearTerritory([owned(5, 5), { ...clue(6, 5), prospectSignature: "BLACKWOOD_CANOPY" }], "me", "FERROUS_DUST")).toBe(false);
    expect(hasProspectClueNearTerritory([clue(6, 5)], "me", "FERROUS_DUST")).toBe(false);
  });

  // Review finding: a clue tile the map no longer decorates (feature tile, or fogged) must not light the tech-panel hint.
  it("ignores clue tiles the map does not show", () => {
    expect(hasProspectClueNearTerritory([owned(5, 5), { ...clue(6, 5), resource: "IRON" }], "me", "FERROUS_DUST")).toBe(false);
    expect(hasProspectClueNearTerritory([owned(5, 5), { ...clue(6, 5), fogged: true }], "me", "FERROUS_DUST")).toBe(false);
  });
});

describe("manifestFit", () => {
  it("prefers a survey report over clue tiles for the resource lead", () => {
    const fit = manifestFit(tech({ revealResource: "titanium" }), input({
      clueNearTerritory: () => true,
      surveyReportFor: (resource) =>
        resource === "TITANIUM"
          ? { id: "s", resource, signature: "FERROUS_DUST", x: 1, y: 1, bearing: "North", distanceBand: "NEAR", confidence: "HIGH", text: "" }
          : undefined
    }));
    expect(fit.goodPickReasons).toEqual(["A town you garrisoned turned up signs of Titanium nearby"]);
  });

  // Regression (fast playtest run 13, pt-explorer): 40 coin for "Reveal Crystal" showed nothing, with no word before or after.
  it("says when a reveal has no signs to go on, and what a sign means", () => {
    expect(manifestFit(tech({ revealResource: "crystal", unlockObservatory: true }), input()).notUsefulYet).toBe("no signs of Crystal near your land so far");
    const led = manifestFit(tech({ revealResource: "titanium" }), input({ clueNearTerritory: () => true }));
    expect(led.notUsefulYet).toBeUndefined();
    expect(led.goodPickReasons).toEqual(["Signs of Titanium near your land. A deposit shows once you see its land"]);
    expect(manifestFit(tech({ unlockHydrogarden: true }), input()).notUsefulYet).toBeUndefined();
  });

  // Regression (fast playtest run 13, pt-explorer): 70 coin for Aether Bridge, then no bridge and no reason.
  it("says an Aether ability needs a tower while you hold none", () => {
    const bridge = tech({ unlockNavalInfiltration: true });
    expect(manifestFit(bridge, input({ ownsAetherTower: false })).notUsefulYet).toBe(`Aether Bridge is cast from an Aether Tower, and you hold none yet. A tower costs ${structureBuildManpowerCost("OBSERVATORY")} manpower and takes 1 Crystal slot, and you have 0 free`);
    expect(manifestFit(bridge, input({ ownsAetherTower: false, resourceSlots: { supply: slots({ CRYSTAL: 2 }), demand: slots() } })).notUsefulYet).toBe(`Aether Bridge is cast from an Aether Tower, and you hold none yet. A tower costs ${structureBuildManpowerCost("OBSERVATORY")} manpower`);
    // Fast playtest run 15, pt-techtree: Augury Office and Siphon said nothing of it.
    expect(manifestFit(tech({ unlockSurveySweep: true, unlockRevealEmpire: true }), input({ ownsAetherTower: false })).notUsefulYet).toContain("Survey Sweep is cast from an Aether Tower");
    expect(manifestFit(tech({ unlockSabotage: true }), input({ ownsAetherTower: false })).notUsefulYet).toContain("Siphon is cast from an Aether Tower");
    expect(manifestFit(bridge, input({ ownsAetherTower: true })).notUsefulYet).toBeUndefined();
    // Round 7 (pt-techtree): 70 coin for Siphon with nothing known to drain, and nothing said so.
    const siphon = tech({ unlockSabotage: true });
    expect(manifestFit(siphon, input({ ownsAetherTower: true, knowsSiphonTarget: false })).notUsefulYet).toBe("Siphon drains an enemy's town or resource tile, and you know of none yet");
    expect(manifestFit(siphon, input({ ownsAetherTower: true, knowsSiphonTarget: true })).notUsefulYet).toBeUndefined();
    expect(manifestFit(tech({ unlockForts: true }), input({ ownsAetherTower: false })).notUsefulYet ?? "").not.toContain("Aether Tower");
  });

  // Regression: "You can build X right away" badged almost every Manifest,
  // because nearly every unlock can be built as soon as you take it.
  it("is not a Good pick just because its structure can be built right away", () => {
    const plenty = slots({ FOOD: 9, TITANIUM: 9, CRYSTAL: 9, UMBRITE: 9 });
    for (const effects of [{ unlockTitaniumRefinery: true }, { unlockAmbaricTransformer: true }, { unlockForts: true }]) {
      const fit = manifestFit(tech(effects), input({ manpower: 100_000, resourceSlots: { supply: plenty, demand: slots() } }));
      expect(fit.goodPickReasons).toEqual([]);
    }
  });

  it("does not recommend a Hydrogarden for tight Food without the manpower to build it", () => {
    const tight = { supply: slots({ FOOD: 3 }), demand: slots({ FOOD: 3 }) };
    expect(manifestFit(tech({ unlockHydrogarden: true }), input({ manpower: 0, resourceSlots: tight })).goodPickReasons).toEqual([]);
    expect(manifestFit(tech({ unlockHydrogarden: true }), input({ manpower: 100_000, resourceSlots: tight })).goodPickReasons).toHaveLength(1);
  });

  it("flags 'not useful yet' when every structure needs a resource you hold none of", () => {
    const fit = manifestFit(tech({ unlockForts: true }), input({ manpower: 10_000 }));
    expect(fit.goodPickReasons).toEqual([]);
    expect(fit.notUsefulYet).toBe("Fort needs Titanium slots, and you hold no Titanium yet");
  });

  it("does not flag 'not useful yet' once you hold that resource", () => {
    const fit = manifestFit(tech({ unlockForts: true }), input({ manpower: 10_000, resourceSlots: { supply: slots({ TITANIUM: 2 }), demand: slots() } }));
    expect(fit.notUsefulYet).toBeUndefined();
  });

  // Regression: Titanium Works was flagged "needs Titanium slots, and you
  // hold no Titanium yet" -- but in its default mode it supplies Titanium.
  it("makes no slot claim about synthesizers, whose slot use depends on mode", () => {
    const fit = manifestFit(tech({ unlockTitaniumWorks: true }), input({ manpower: 10_000 }));
    expect(fit.goodPickReasons).toEqual([]);
    expect(fit.notUsefulYet).toBeUndefined();
  });

  // Regression: Aether Resonance Core reveals Crystal and unlocks Crystal-slot
  // Aether Towers; "needs Crystal, you hold none" was backwards for the very
  // Manifest that lets you find Crystal.
  it("never calls the revealed resource missing", () => {
    const fit = manifestFit(tech({ revealResource: "crystal", unlockObservatory: true }), input({ manpower: 10_000 }));
    expect(fit.notUsefulYet ?? "").not.toContain("you hold no");
  });
});

// Regression: unlocks without a usable location, or redundant Food capacity,
// must not be presented as immediate recommendations.
describe("Manifest build fit", () => {
  it("does not recommend a Hydrogarden without an owned usable Farm", () => {
    expect(manifestFit(tech({ unlockHydrogarden: true }), input({ manpower: 100_000, hasBuildSite: () => false })).goodPickReasons).toEqual([]);
  });
  it("does not recommend more Food when there is ample spare capacity", () => {
    expect(manifestFit({ ...tech({ unlockHydrogarden: true }), id: "agriculture" }, input({ manpower: 100_000, ownsFish: true,
      resourceSlots: { supply: slots({ FOOD: 20 }), demand: slots({ FOOD: 2 }) } })).goodPickReasons).toEqual([]);
  });
  it("recommends a buildable Hydrogarden when Food capacity is tight", () => {
    expect(manifestFit(tech({ unlockHydrogarden: true }), input({ manpower: 100_000,
      resourceSlots: { supply: slots({ FOOD: 3 }), demand: slots({ FOOD: 3 }) } })).goodPickReasons).toContain("Your Food capacity is tight, and you can build a Hydrogarden right away");
  });
  it("recommends the fish bonus only with owned Fish and tight Food capacity", () => {
    const agriculture = { ...tech({ unlockHydrogarden: true }), id: "agriculture" };
    expect(manifestFit(agriculture, input({ ownsFish: true, hasBuildSite: () => false })).goodPickReasons).toContain("Your Fish tiles gain +1 Food slot each, helping your tight Food capacity");
    expect(manifestFit(agriculture, input({ ownsFish: false, hasBuildSite: () => false })).goodPickReasons).toEqual([]);
  });
});
