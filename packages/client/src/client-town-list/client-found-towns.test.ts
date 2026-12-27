// Ahead remembers unclaimed towns the player found, and never hints at ones they haven't (owner, 2026-12-27).
import { describe, expect, it } from "vitest";
import { WORLD_WIDTH } from "@border-empires/shared";
import { foundTownsHtml } from "../client-hud-v2/client-hud-v2-chronicle-ahead.js";
import type { Tile } from "../client-types.js";
import { FOUND_TOWNS_CAP, foundTowns } from "./client-found-towns.js";

const tile = (x: number, y: number, extra: Record<string, unknown> = {}): Tile => ({ x, y, terrain: "LAND", ...extra }) as unknown as Tile;
const mine = (x: number, y: number): Tile => tile(x, y, { ownerId: "me", ownershipState: "SETTLED" });
const town = (x: number, y: number, name: string, extra: Record<string, unknown> = {}): Tile => tile(x, y, { town: { type: "MARKET", populationTier: "TOWN", name }, ...extra });
const state = (tiles: Tile[]) => ({ me: "me", tiles: new Map(tiles.map((t) => [`${t.x},${t.y}`, t])) });

describe("found towns", () => {
  it("keeps a found town listed once it is back under fog", () => {
    expect(foundTowns(state([mine(0, 0), town(5, 0, "Farhold", { fogged: true })]))).toEqual({ towns: [{ name: "Farhold", x: 5, y: 0, fogged: true }], more: 0 });
  });

  it("reads a remembered town sent with only its summary fields", () => {
    expect(foundTowns(state([mine(0, 0), tile(5, 0, { fogged: true, townType: "MARKET", townName: "Mistholm" })])).towns[0]?.name).toBe("Mistholm");
  });

  it("leaves out towns someone holds, yours included", () => {
    expect(foundTowns(state([mine(0, 0), town(1, 0, "Mine", { ownerId: "me" }), town(2, 0, "Rival", { ownerId: "ai-1" }), town(3, 0, "Camp", { ownerId: "barbarian-1", fogged: true })]))).toEqual({ towns: [], more: 0 });
  });

  it("lists the nearest to your land first, across the world seam, and counts the rest", () => {
    const found = foundTowns(state([mine(0, 0), town(40, 0, "D"), town(9, 0, "C"), town(6, 0, "B"), town(WORLD_WIDTH - 2, 0, "A")]));
    expect(found.towns.map((t) => t.name)).toEqual(["A", "B", "C"]);
    expect(found.towns).toHaveLength(FOUND_TOWNS_CAP);
    expect(found.more).toBe(1);
  });

  it("still lists them for a House with no land", () => {
    expect(foundTowns(state([town(9, 0, "C"), town(6, 0, "B")])).towns.map((t) => t.name)).toEqual(["B", "C"]);
  });

  // Review of #3405: "nearest" was measured from 64 sampled tiles, so a town on a big empire's border could lose its row.
  it("measures from all your land, however large", () => {
    const land = Array.from({ length: 40 * 40 }, (_, i) => mine(10 + (i % 40), 10 + Math.floor(i / 40)));
    const found = foundTowns(state([...land, town(9, 13, "Border"), town(50, 21, "East"), town(27, 50, "South"), town(13, 7, "Three"), town(47, 7, "Also")]));
    expect(found.towns.map((t) => t.name)).toEqual(["Border", "East", "South"]);
  });

  it("shows the place only: no distance, direction or route, and nothing about towns not found", () => {
    const html = foundTownsHtml(foundTowns(state([mine(0, 0), town(5, 0, "Far<hold", { fogged: true }), town(3, 0, "Near")])));
    const words = html.replace(/<[^>]+>/g, "|");
    expect(words.split("|").filter(Boolean)).toEqual(["UNCLAIMED TOWNS YOU FOUND", "Near", "Show", "Far&lt;hold · last seen unclaimed", "Show"]);
    expect(html).toContain(`data-v2-ahead-focus data-x="5" data-y="0"`);
    // Show centres the map; it does not open the tile's orders.
    expect(html).not.toContain("data-v2-ahead-select");
    const none = foundTownsHtml(foundTowns(state([mine(0, 0)])));
    expect(none.replace(/<[^>]+>/g, "|").split("|").filter(Boolean)).toEqual(["UNCLAIMED TOWNS YOU FOUND", "No unclaimed towns found."]);
    expect(none).not.toContain("<button");
  });
});
