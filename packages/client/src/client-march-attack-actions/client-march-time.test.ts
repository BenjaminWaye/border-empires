import { WORLD_WIDTH } from "@border-empires/shared";
import { expect, it } from "vitest";
import { marchStrikeNote, marchTravel, marchTravelMs, type MarchStep } from "./client-march-time.js";
import { marchSheetNote } from "../client-arrow-gesture-confirm-sheet.js";
import type { Tile } from "../client-types.js";

const route = (kinds: string, sailMs = 0): MarchStep[] => [...kinds].map((kind) => ({ kind: kind === "F" ? "FIGHT" : kind === "C" ? "CLAIM" : "OWN", sailMs }));

// Regression (fast playtest run 12, pt-warlord): "Flag fills in ~5m" for a town that fell after 10m 23s.
it("counts the way to the target, not only the fill", () => {
  const warlord = route("CCCCCCCFFFFFF");
  expect(marchTravelMs(warlord) / 60_000).toBeGreaterThan(5);
  expect(marchStrikeNote(5 * 60_000, warlord)).toBe("Strikes in ~12m, 13 tiles away · can be attacked while filling");
});

it("fills while it walks over open land", () => {
  expect(marchStrikeNote(5 * 60_000, route("CCF"))).toContain("Strikes in ~5m, 3 tiles away");
  expect(marchStrikeNote(0, route("F"))).toBe("Strikes in ~1m, 1 tile away");
});

it("replaces the fill line on the Commit march sheet, but not while the pool can't fill the flag", () => {
  const keyFor = (x: number, y: number): string => `${x},${y}`;
  const state = { me: "me", manpower: 1_000, manpowerCap: 1_000, tiles: new Map([["9,5", { x: 9, y: 5, terrain: "LAND", ownerId: "foe" } as Tile]]) };
  const note = (manpower: number): string => marchSheetNote({ ...state, manpower }, { x: 5, y: 5 }, { x: 9, y: 5 }, keyFor, 500, 0.8, undefined, route("CCCF"));
  expect(note(1_000)).toMatch(/Strikes in ~\d+m, 4 tiles away/);
  expect(note(1_000)).not.toContain("Flag fills in");
  expect(note(100)).toContain("Flag waits for manpower");
});

// Review of #3432: the fights were read off the straight arrow, and a crossing took no time.
it("reads the fights off the route, round a bay and over the map's edge", () => {
  const keyFor = (x: number, y: number): string => `${x},${y}`;
  const tiles = new Map<string, Tile>();
  const put = (x: number, y: number, ownerId?: string, terrain = "LAND"): void => { tiles.set(keyFor(x, y), { x, y, terrain, ...(ownerId ? { ownerId } : {}) } as Tile); };
  for (let y = 0; y <= 12; y += 1) for (let x = 0; x <= 10; x += 1) put(x, y, undefined, "SEA");
  for (const [x, y, owner] of [[2, 5, "me"], [3, 6, "me"], [4, 7, "foe"], [5, 7, "foe"], [6, 6], [7, 5, "foe"]] as const) put(x, y, owner);
  expect(marchTravel({ me: "me", tiles }, { x: 2, y: 5 }, { x: 7, y: 5 }, keyFor).map(({ kind }) => kind)).toEqual(["OWN", "FIGHT", "FIGHT", "CLAIM", "FIGHT"]);

  const seam = new Map<string, Tile>();
  const last = WORLD_WIDTH - 1;
  for (const [x, owner] of [[last, "me"], [0, "me"], [1, "foe"], [200, "foe"], [201, "foe"]] as const) seam.set(keyFor(x, 5), { x, y: 5, terrain: "LAND", ownerId: owner } as Tile);
  expect(marchTravel({ me: "me", tiles: seam }, { x: last, y: 5 }, { x: 1, y: 5 }, keyFor).map(({ kind }) => kind)).toEqual(["OWN", "FIGHT"]);
});

it("adds the crossing to every step beyond it", () => {
  expect(marchTravelMs(route("FF", 10_000)) - marchTravelMs(route("FF"))).toBe(20_000);
});
