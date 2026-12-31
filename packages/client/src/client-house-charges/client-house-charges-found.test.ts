// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HouseChargeView } from "@border-empires/shared";
import { resetFullscreenCardQueueForTests } from "../client-fullscreen-card-queue/client-fullscreen-card-queue.js";
import { resetUnlockCelebrationsForTests } from "../client-unlock-celebration/client-unlock-celebration.js";
import type { Tile } from "../client-types.js";
import { celebrateFoundRegions, chargeRegionNameAt, resetFoundRegionsForTests } from "./client-house-charges-found.js";

const sands = (kept: boolean): HouseChargeView => ({
  id: "d1", kind: "DESERT", title: "The Ashclock Sands", rarity: "COMMON", renown: 1, kept, held: false, size: 0,
  searchCircle: { x: 5, y: 5, radius: 9 }, targets: [{ key: "r:1", name: "The Ashclock Sands", x: 5, y: 5 }], areaTiles: 36, areaTileKeys: ["5,5", "5,6"]
});
const stateWith = (kept: boolean, seen: string[], tilesRevision = 1) => ({
  tiles: new Map(seen.map((key) => [key, { terrain: "LAND" } as Tile])),
  houseCharges: { type: "HOUSE_CHARGES" as const, dealtAt: 1, choiceClosesAt: 2, charges: [sands(kept)] },
  tilesRevision
});
const cardText = (): string => document.querySelector(".uc-card")?.textContent ?? "";

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  resetFoundRegionsForTests();
  resetUnlockCelebrationsForTests();
  resetFullscreenCardQueueForTests();
  document.body.innerHTML = "";
});

// Regression (fast playtest run 6, pt-explorer): a day's search for the Sands ended on a tile that just said "Sand".
describe("a charge's desert or tundra, found", () => {
  it("gets one card, when its first tile is seen", () => {
    celebrateFoundRegions(stateWith(true, ["1,1"]));
    expect(cardText()).toBe("");
    celebrateFoundRegions(stateWith(true, ["1,1", "5,5"], 2));
    expect(cardText()).toContain("The Ashclock Sands");
    // A player on their first minutes has not met charges yet, so the card says only what was found (owner, 2026-12-29).
    expect(cardText()).toContain("36 tiles of desert");
    expect(cardText()).not.toMatch(/charge/i);
    document.querySelector<HTMLElement>("[data-uc-close]")?.click();
    celebrateFoundRegions(stateWith(true, ["5,5", "5,6"], 3));
    expect(cardText()).toBe("");
  });

  it("says nothing about land already in view when the charge was dealt", () => {
    celebrateFoundRegions(stateWith(false, ["5,5"]));
    celebrateFoundRegions(stateWith(true, ["5,5"], 2));
    expect(cardText()).toBe("");
  });

  it("names its tiles, for a kept charge only", () => {
    expect(chargeRegionNameAt(stateWith(true, []), "5,6")).toBe("The Ashclock Sands");
    expect(chargeRegionNameAt(stateWith(true, []), "9,9")).toBeUndefined();
    expect(chargeRegionNameAt(stateWith(false, []), "5,6")).toBeUndefined();
  });
});
