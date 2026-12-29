import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { attackSheetNotes, isWarningNote, launchLandWatch, marchingFlagDrainNote, rivalReachLandNote } from "./client-attack-sheet-notes.js";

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

  // Review of #3422: the flags are never pooled, and one far flag or one strike on the march's target hid the rest.
  it("pays strike by strike, from one unbesieged flag in range of each", () => {
    const halves = world([{ x: 10, y: 10, ownerId: "me", muster: marching(480) }, { x: 12, y: 10, ownerId: "me", muster: flag(20) }, { x: 13, y: 10, ownerId: "me", muster: flag(20) }]);
    expect(marchingFlagDrainNote(halves, [strike(11, 30)])).toContain("May draw on");
    const wide = world([{ x: 30, y: 12, ownerId: "me", muster: marching(480) }, { x: 10, y: 10, ownerId: "me", muster: flag(300) }]);
    expect(marchingFlagDrainNote(wide, [strike(11, 25)])).toBe("");
    expect(marchingFlagDrainNote(wide, [strike(11, 25), strike(29, 25)])).toContain("May draw on");
    const lone = world([{ x: 10, y: 10, ownerId: "me", muster: marching(480) }]);
    expect(marchingFlagDrainNote(lone, [{ target: { x: 30, y: 10 }, origin: { x: 11, y: 10 }, commit: 25 }, strike(12, 25)])).toContain("May draw on");
    expect(marchingFlagDrainNote(lone, [{ target: { x: 13, y: 9 }, origin: undefined, commit: 25 }])).toContain("May draw on");
    const besieged = world([{ x: 10, y: 10, ownerId: "me", muster: marching(480) }, { x: 12, y: 10, ownerId: "me", muster: flag(300) }]);
    besieged.incomingAttacksByTile.set("12,10", { attackerName: "Rival", resolvesAt: 9_000 } as never);
    expect(marchingFlagDrainNote(besieged, [strike(11, 25)], 1_000)).toContain("May draw on");
    expect(marchingFlagDrainNote(besieged, [strike(11, 25)], 10_000)).toBe("");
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
    expect(noteFor([land(1)])).toBe("Can't be garrisoned until House Kettleford's towns and beacons there fall");
  });

  it("counts only the tiles it holds for", () => {
    expect(noteFor([land(1), land(2, { reachOwnerId: "me" }), land(3, { economicStructure: { type: "RELAY_BEACON" } as NonNullable<Tile["economicStructure"]> })])).toMatch(/^1 of 3 tiles can't be garrisoned until House Kettleford's/);
  });

  it("is silent for a town, a beacon, unclaimed reach and my own reach", () => {
    expect(noteFor([land(1, { economicStructure: { type: "RELAY_BEACON" } as NonNullable<Tile["economicStructure"]> })])).toBe("");
    expect(noteFor([land(1, { dockId: "d" })])).toBe("");
    expect(noteFor([land(1, { reachOwnerId: "me" })])).toBe("");
    expect(noteFor([{ x: 1, y: 5, ownerId: "rival" }])).toBe("");
  });
});

describe("launchLandWatch", () => {
  const target = { x: 5, y: 5, terrain: "LAND" } as Tile;
  const origin = { x: 4, y: 5, terrain: "LAND", ownerId: "me" } as Tile;

  // Regression (fast playtest run 10, pt-predator): a counter-attack took the launch land while the sheet said 100%.
  it("warns once the last launch tile is gone", () => {
    let held: Tile | undefined = origin;
    const lost = launchLandWatch([target], () => held);
    expect(lost()).toBe("");
    held = undefined;
    expect(lost()).toContain("Out of reach");
    held = origin;
    expect(lost()).toBe("");
  });

  it("stays quiet for a target with no launch tile from the start, reached by sea", () => {
    expect(launchLandWatch([target], () => undefined)()).toBe("");
  });

  it("stays quiet while any target can still be reached", () => {
    let near: Tile | undefined = origin;
    const lost = launchLandWatch([target, { ...target, x: 6 }], (x) => (x === 5 ? origin : near));
    near = undefined;
    expect(lost()).toBe("");
  });
});
