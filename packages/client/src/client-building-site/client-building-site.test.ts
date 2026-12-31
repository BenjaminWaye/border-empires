import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { groundSuits, setWorldSeed, terrainAt } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { bestPlotFor } from "./client-building-site.js";

const land = (x: number, y: number, extra: object = {}): Tile => ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra }) as Tile;

describe("best plot after a build", () => {
  beforeAll(() => setWorldSeed(4711, "continents"));
  afterAll(() => setWorldSeed(1));

  // Seen on the map 2026-12-31: after Build here the next frame landed on a +1.5 plot with a +2 one open, because the
  // building just ordered was not on any tile yet.
  it("counts the one just ordered as a neighbour", () => {
    const plain = (x: number, y: number): boolean => terrainAt(x, y) === "LAND" && !groundSuits("ore", x, y, () => undefined);
    let hub: { x: number; y: number } | undefined;
    for (let y = 60; y < 390 && !hub; y += 1) for (let x = 5; x < 390 && !hub; x += 1) if ([-1, 0, 1].every((dx) => [-1, 0, 1].every((dy) => plain(x + dx, y + dy)))) hub = { x, y };
    const { x, y } = hub!;
    const town = land(x, y, { town: { type: "MARKET", populationTier: "TOWN", name: "Alder" } });
    const far = land(x - 1, y + 1), beside = land(x + 1, y);
    const state = { me: "me", tiles: new Map([town, far, beside].map((tile) => [`${tile.x},${tile.y}`, tile])) };
    expect(bestPlotFor(state, town, "MANUFACTORY", [far, beside])).toBe(far);
    expect(bestPlotFor({ ...state, ordered: [`${x + 1},${y - 1}`] }, town, "MANUFACTORY", [far, beside])).toBe(beside);
  });
});
