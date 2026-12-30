import { expect, it } from "vitest";
import { marchStrikeNote, marchTravelMs } from "./client-march-time.js";
import { marchSheetNote } from "../client-arrow-gesture-confirm-sheet.js";
import type { Tile } from "../client-types.js";

// Regression (fast playtest run 12, pt-warlord): "Flag fills in ~5m" for a town that fell after 10m 23s.
it("counts the way to the target, not only the fill", () => {
  const warlord = { steps: 13, claims: 7, fights: 6 };
  expect(marchTravelMs(warlord) / 60_000).toBeGreaterThan(5);
  expect(marchStrikeNote(5 * 60_000, warlord)).toBe("Strikes in ~12m, 13 tiles away · can be attacked while filling");
});

it("fills while it walks over open land", () => {
  expect(marchStrikeNote(5 * 60_000, { steps: 3, claims: 2, fights: 1 })).toContain("Strikes in ~5m, 3 tiles away");
  expect(marchStrikeNote(0, { steps: 1, claims: 0, fights: 1 })).toContain("Strikes in ~1m, 1 tile away");
});

it("replaces the fill line on the Commit march sheet, but not while the pool can't fill the flag", () => {
  const keyFor = (x: number, y: number): string => `${x},${y}`;
  const state = { me: "me", manpower: 1_000, manpowerCap: 1_000, tiles: new Map([["9,5", { x: 9, y: 5, terrain: "LAND", ownerId: "foe" } as Tile]]) };
  const note = (manpower: number): string => marchSheetNote({ ...state, manpower }, { x: 5, y: 5 }, { x: 9, y: 5 }, keyFor, 500, 0.8, undefined, { steps: 4, claims: 3, fights: 1 });
  expect(note(1_000)).toMatch(/Strikes in ~\d+m, 4 tiles away/);
  expect(note(1_000)).not.toContain("Flag fills in");
  expect(note(100)).toContain("Flag waits for manpower");
});
