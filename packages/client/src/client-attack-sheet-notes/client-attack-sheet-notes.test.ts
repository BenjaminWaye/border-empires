import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { attackSheetNotes, isWarningNote, marchingFlagDrainNote, rivalReachLandNote } from "./client-attack-sheet-notes.js";

const world = (tiles: Array<Partial<Tile> & { x: number; y: number }>): ClientState => {
  const state = createInitialState();
  state.me = "me";
  state.playerNames.set("rival", "House Kettleford");
  for (const tile of tiles) state.tiles.set(`${tile.x},${tile.y}`, { terrain: "LAND", ...tile } as Tile);
  return state;
};
const flag = (amount: number, extra: Partial<NonNullable<Tile["muster"]>> = {}): NonNullable<Tile["muster"]> => ({ ownerId: "me", amount, mode: "HOLD", updatedAt: 0, ...extra });
const marching = (amount: number): NonNullable<Tile["muster"]> => flag(amount, { mode: "MARCH", commitManpower: 594, targetX: 30, targetY: 10 });
const strike = (x: number, commit: number) => ({ target: { x, y: 9 }, origin: { x, y: 10 }, commit });

describe("attackSheetNotes", () => {
  it("puts the price first, marks each warning and keeps the rest on one line", () => {
    const text = attackSheetNotes({ lead: ["Spends 20 MP", ""], warnings: ["Risk one\nRisk two", ""], facts: ["Flag fills in ~6m", "", "May pause growth 1h in 1 of your towns"] });
    const lines = text.split("\n");
    expect(lines).toEqual(["Spends 20 MP", "⚠ Risk one", "⚠ Risk two", "Flag fills in ~6m · May pause growth 1h in 1 of your towns"]);
    expect(lines.map(isWarningNote)).toEqual([false, true, true, false]);
  });

  it("is empty with nothing to say", () => {
    expect(attackSheetNotes({ lead: [""], warnings: [""], facts: [""] })).toBe("");
  });
});

// Fast playtest run 9, pt-warlord: a region attack drained the flag saving for a beacon from 480 to 49, unannounced.
describe("marchingFlagDrainNote", () => {
  it("warns when the other flags in range can't pay for the whole attack", () => {
    const state = world([{ x: 10, y: 10, ownerId: "me", muster: marching(480) }, { x: 12, y: 10, ownerId: "me", muster: flag(30) }]);
    expect(marchingFlagDrainNote(state, [strike(11, 25), strike(12, 25)])).toBe("May draw on your flag marching to (30, 10)");
  });

  it("stays quiet when another flag covers it, the march is out of range, or it is the march's own target", () => {
    const covered = world([{ x: 10, y: 10, ownerId: "me", muster: marching(480) }, { x: 12, y: 10, ownerId: "me", muster: flag(60) }]);
    expect(marchingFlagDrainNote(covered, [strike(11, 25), strike(12, 25)])).toBe("");
    const far = world([{ x: 10, y: 10, ownerId: "me", muster: marching(480) }]);
    expect(marchingFlagDrainNote(far, [strike(21, 25)])).toBe("");
    expect(marchingFlagDrainNote(far, [{ target: { x: 30, y: 10 }, origin: { x: 11, y: 10 }, commit: 25 }])).toBe("");
  });

  it("ignores a plain waiting flag", () => {
    const state = world([{ x: 10, y: 10, ownerId: "me", muster: flag(10) }]);
    expect(marchingFlagDrainNote(state, [strike(11, 25)])).toBe("");
  });
});

// Same run: 61 fights won inside a rival's reach added 2 tiles that count.
describe("rivalReachLandNote", () => {
  const land = (x: number, extra: Partial<Tile> = {}): Partial<Tile> & { x: number; y: number } => ({ x, y: 5, ownerId: "rival", reachOwnerId: "rival", ...extra });
  const noteFor = (tiles: Array<Partial<Tile> & { x: number; y: number }>): string => {
    const state = world(tiles);
    return rivalReachLandNote(state, [...state.tiles.values()]);
  };

  it("says the land can't be garrisoned yet, and why", () => {
    expect(noteFor([land(1)])).toBe("Inside House Kettleford Reach · can't be garrisoned until their towns and beacons there fall");
  });

  it("counts only the tiles it holds for", () => {
    expect(noteFor([land(1), land(2, { reachOwnerId: "me" }), land(3, { economicStructure: { type: "RELAY_BEACON" } as NonNullable<Tile["economicStructure"]> })])).toMatch(/^1 of 3 tiles inside House Kettleford Reach/);
  });

  it("is silent for a town, a beacon, unclaimed reach and my own reach", () => {
    expect(noteFor([land(1, { economicStructure: { type: "RELAY_BEACON" } as NonNullable<Tile["economicStructure"]> })])).toBe("");
    expect(noteFor([land(1, { dockId: "d" })])).toBe("");
    expect(noteFor([land(1, { reachOwnerId: "me" })])).toBe("");
    expect(noteFor([{ x: 1, y: 5, ownerId: "rival" }])).toBe("");
  });
});
