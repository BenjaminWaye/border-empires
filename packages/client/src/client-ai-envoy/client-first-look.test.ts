import { describe, expect, it } from "vitest";
import { NEWCOMER_PROTECTION_MS } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { FIRST_LOOK_MS, firstLookRound } from "./client-first-look.js";

const LANDED = 1_000_000;
const stateWith = (newcomer = true) => {
  const state = createInitialState();
  state.me = "me";
  const afc = newcomer ? { newcomerProtection: { ownerId: "me", until: LANDED + NEWCOMER_PROTECTION_MS } } : {};
  state.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "me", afc } as unknown as Tile);
  return state;
};

// Six-player playtest 2026-12-31: four of six met a rival's demand for all their coin before their own land.
describe("a new player's first look round", () => {
  it("holds a rival's first card for the first minutes after landing", () => {
    expect(firstLookRound(stateWith(), LANDED + 5_000)).toBe(true);
    expect(firstLookRound(stateWith(), LANDED + FIRST_LOOK_MS)).toBe(false);
  });

  it("ends with the first drone's report, and never holds for a House that is no newcomer", () => {
    const state = stateWith();
    state.scoutDroneReport = {} as NonNullable<typeof state.scoutDroneReport>;
    expect(firstLookRound(state, LANDED + 5_000)).toBe(false);
    expect(firstLookRound(stateWith(false), LANDED + 5_000)).toBe(false);
  });
});
