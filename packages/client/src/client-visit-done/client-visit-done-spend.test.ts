import { beforeEach, describe, expect, it } from "vitest";
import { createInitialState, type ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { beaconManpowerForState, openLandForState } from "./client-visit-done-spend.js";

let state: ClientState;
const put = (x: number, y: number, extra: Partial<Tile> = {}): void => { state.tiles.set(`${x},${y}`, { x, y, terrain: "LAND", ...extra } as Tile); };
const mine = (ownershipState: NonNullable<Tile["ownershipState"]>, extra: Partial<Tile> = {}): Partial<Tile> => ({ ownerId: "me", ownershipState, ...extra });

beforeEach(() => {
  state = createInitialState();
  Object.assign(state, { me: "me", manpower: 1_454, manpowerCap: 1_386, gold: 1_000, authSessionReady: true });
  const reach: string[] = [];
  // A garrisoned tile at (50, 50) with its reach of 3; known open ground all round, further than that.
  for (let y = 40; y <= 60; y += 1) for (let x = 40; x <= 60; x += 1) {
    put(x, y);
    if (Math.max(Math.abs(x - 50), Math.abs(y - 50)) <= 3) reach.push(`${x},${y}`);
  }
  put(50, 50, mine("SETTLED"));
  state.serverReach = new Set(reach);
  state.serverReachRevision = 1;
});

describe("what the pool can still buy", () => {
  it("counts only open land in reach, in sight and not claimed by someone else", () => {
    expect(openLandForState(state).expand).toBe(48);
    put(51, 50, { ownerId: "rival", ownershipState: "FRONTIER" });
    put(52, 50, { reachOwnerId: "rival" });
    put(53, 50, { fogged: true });
    put(50, 51, { terrain: "MOUNTAIN" });
    expect(openLandForState(state).expand).toBe(44);
  });

  it("offers no land the pool can't claim and garrison", () => {
    state.manpower = state.settleManpowerCost;
    expect(openLandForState(state)).toEqual({ expand: 0, site: undefined });
  });

  it("finds a held deposit or dock without a garrison, but not plain frontier", () => {
    put(51, 50, mine("FRONTIER"));
    expect(openLandForState(state).site).toBeUndefined();
    put(52, 50, mine("FRONTIER", { resource: "FARM" }));
    expect(openLandForState(state).site).toEqual({ x: 52, y: 50, name: "grain" });
  });

  it("finds a dock or relic outside reach, which garrisons anywhere, but not a deposit there", () => {
    put(59, 50, mine("FRONTIER", { resource: "FARM" }));
    expect(openLandForState(state).site).toBeUndefined();
    put(58, 50, mine("FRONTIER", { dockId: "d1" }));
    expect(openLandForState(state).site).toEqual({ x: 58, y: 50, name: "dock" });
    put(58, 50, mine("SETTLED", { dockId: "d1" }));
    put(57, 50, mine("FRONTIER", { naturalWonder: { type: "X" } as unknown as NonNullable<Tile["naturalWonder"]> }));
    expect(openLandForState(state).site?.name).toBe("relic");
  });
});

describe("a Relay Beacon to build", () => {
  // Owner, 2026-12-29: the first five need no FOOD slot.
  it("is offered with no FOOD slot free while fewer than five stand", () => {
    state.resourceSlots = undefined as never;
    expect(beaconManpowerForState(state)).toMatchObject({ owned: 0 });
    expect(beaconManpowerForState(state)?.manpower).toBeGreaterThan(0);
  });

  it("is not offered with no AFC: the server refuses every build", () => {
    state.afcRecovery = { requiredSince: 1 } as NonNullable<ClientState["afcRecovery"]>;
    expect(beaconManpowerForState(state)).toBeUndefined();
  });

  it("is not offered to a pool that can't pay, or where it adds no reach", () => {
    state.manpower = 5;
    expect(beaconManpowerForState(state)).toBeUndefined();
    state.manpower = 1_454;
    state.serverReach = new Set();
    state.tiles.delete("50,50");
    expect(beaconManpowerForState(state)).toBeUndefined();
  });
});
