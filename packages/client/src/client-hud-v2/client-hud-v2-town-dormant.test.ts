import { describe, expect, it } from "vitest";
import type { Tile, TileMenuView } from "../client-types.js";
import { tileFactsFor } from "./client-hud-v2-tile-facts.js";
import { townScreenRegions } from "./client-hud-v2-town.js";
import { dormancyReason, townDormantRows } from "./client-hud-v2-town-dormant.js";

// Playtest Run 6, day 6: the Colonial Charter's free Incubation Engines landed dormant (no FOOD slot) and only
// the top bar's "-5 short" said so. The engine's own tile now says "needs a Food slot" (a slot, not stored Food), and so does its town's screen.
const view = (over: Partial<TileMenuView> = {}): TileMenuView => ({ title: "Halveth (5, 5)", subtitle: "", tabs: ["actions"], overviewLines: [], actions: [], buildings: [], crystal: [], ...over });
const town = {
  x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
  town: { name: "Halveth", type: "MARKET", population: 500, populationTier: "TOWN" }
} as unknown as Tile;
const engine = { x: 6, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "INCUBATION_ENGINE", status: "active" } } as Tile;
const tiles = new Map<string, Tile>([["5,5", town], ["6,5", engine]]);
const foodShort = [{ key: "6,5:economicStructure", resources: ["FOOD" as const] }];

describe("a dormant Incubation Engine says why", () => {
  it("words the reason from the slot it lacks", () => {
    expect(dormancyReason(["FOOD"])).toBe("Needs a Food slot");
    expect(dormancyReason(["TITANIUM", "CRYSTAL"])).toBe("Needs a Titanium / Crystal slot");
  });

  it("its own tile says it needs Food", () => {
    const facts = tileFactsFor(engine, { overviewLines: [] }, "me", Date.now(), (t, field) => (t.x === 6 && field === "economicStructure" ? ["FOOD"] : undefined));
    expect(facts).toContainEqual({ label: "State", value: "Dormant · needs a Food slot", tone: "warn" });
  });

  it("its town's screen lists it under Dormant with the reason", () => {
    const rows = townDormantRows({ me: "me", tiles, dormantStructures: foodShort }, town);
    expect(rows).toEqual([{ key: "6,5", name: "Incubation Engine", reason: "Needs a Food slot" }]);
    const { left } = townScreenRegions({ town, focus: town, townView: view(), focusView: view(), townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined, dormantHere: rows });
    expect(left).toContain('<div class="v2t-h">Dormant</div>');
    expect(left).toContain("Incubation Engine");
    expect(left).toContain("Needs a Food slot");
  });

  it("leaves out another town's buildings and shows nothing when all are running", () => {
    const elsewhere = { ...town, x: 40, y: 40 } as Tile;
    expect(townDormantRows({ me: "me", tiles, dormantStructures: foodShort }, elsewhere)).toEqual([]);
    expect(townDormantRows({ me: "me", tiles, dormantStructures: [] }, town)).toEqual([]);
    const { left } = townScreenRegions({ town, focus: town, townView: view(), focusView: view(), townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined });
    expect(left).not.toContain("Dormant");
  });
});
