import { describe, expect, it } from "vitest";
import { winChancePaintColorForTile2D } from "./client-map-render-2d-combat-overlays.js";

describe("winChancePaintColorForTile2D", () => {
  it("returns undefined when no paint is armed", () => {
    expect(winChancePaintColorForTile2D(undefined, 5, 5)).toBeUndefined();
  });

  it("returns undefined for a tile outside the armed entries", () => {
    const paint = { targetX: 5, targetY: 5, expiresAt: Date.now() + 1000, entries: [{ x: 5, y: 5, winChance: 0.5, color: "#abc" }] };
    expect(winChancePaintColorForTile2D(paint, 9, 9)).toBeUndefined();
  });

  it("returns the entry's win chance and color for a tile it covers", () => {
    const paint = { targetX: 5, targetY: 5, expiresAt: Date.now() + 1000, entries: [{ x: 6, y: 4, winChance: 0.7, color: "#def" }] };
    expect(winChancePaintColorForTile2D(paint, 6, 4)).toEqual({ winChance: 0.7, color: "#def" });
  });

  // Six-player playtest 2027-01-01 (pt-warlord): zoomed out, a march's odds read "10100%".
  it("drops labels that would run into each other when tiles are small, never the target's", () => {
    const entries = [1, 2, 3, 4, 5].map((x) => ({ x, y: 0, winChance: 1, color: "#fff" }));
    const paint = { targetX: 5, targetY: 0, expiresAt: 1, entries };
    const shown = (size: number): number[] => entries.filter((e) => winChancePaintColorForTile2D(paint, e.x, e.y, size)).map((e) => e.x);
    expect(shown(40)).toEqual([1, 2, 3, 4, 5]);
    expect(shown(16)).toEqual([1, 3, 5]);
  });
});
