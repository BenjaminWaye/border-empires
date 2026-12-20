// Slots taken by builds still in the development queue (second review of #3357).
import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { pendingSlotUse, slotFitAfterPending } from "./client-resource-slot-pending.js";

type State = ReturnType<typeof createInitialState>;

const slots = (free: Partial<Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>>) => ({
  supply: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0, ...free },
  demand: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }
});

const makeState = (free: Parameters<typeof slots>[0] = {}): State => {
  const state = createInitialState();
  state.me = "me";
  state.resourceSlots = slots(free) as State["resourceSlots"];
  return state;
};

let nextX = 0;
const queue = (state: State, structureType: string, extra: { tier?: string; tile?: Partial<Tile> } = {}): void => {
  const x = (nextX += 1);
  const tileKey = `${x},0`;
  state.tiles.set(tileKey, { x, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra.tile } as Tile);
  state.developmentQueue.push({
    kind: "BUILD", x, y: 0, tileKey, label: structureType, optimisticKind: structureType as never,
    payload: { type: "BUILD_STRUCTURE", x, y: 0, structureType, ...(extra.tier ? { tier: extra.tier as never } : {}) }
  });
};

const withDomainEffect = (state: State, key: string, value: number): void => {
  state.domainCatalog = [{ id: "d1", effects: { [key]: value } }] as never;
  state.domainIds = ["d1"];
};

describe("pendingSlotUse", () => {
  it("counts only queued builds, not a build already sent", () => {
    const state = makeState({ FOOD: 3 });
    queue(state, "MANUFACTORY");
    state.tiles.set("9,9", { x: 9, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", optimisticPending: "structure_build",
      economicStructure: { ownerId: "me", type: "VIVARIUM", status: "under_construction" } } as Tile);
    state.optimisticTileSnapshots.set("9,9", { x: 9, y: 9 } as Tile);
    expect(pendingSlotUse(state).used).toEqual({ FOOD: 1 });
  });

  it("counts an in-place upgrade's extra slots only", () => {
    const state = makeState();
    state.techIds = ["fortified-walls", "siegecraft"];
    queue(state, "FORT", { tier: "TITANIUM_BASTION", tile: { fort: { ownerId: "me", status: "active", variant: "FORT" } as never } });
    queue(state, "SIEGE_BATTERY", { tier: "SIEGE_TOWER", tile: { siegeBattery: { ownerId: "me", status: "active", variant: "SIEGE_BATTERY" } as never } });
    expect(pendingSlotUse(state).used).toEqual({ TITANIUM: 1, UMBRITE: 1 });
  });

  it("uses a queued fort's or siege build's chosen tier", () => {
    const state = makeState();
    state.techIds = ["fortified-walls", "steelworking", "siegecraft", "standing-army"];
    queue(state, "FORT", { tier: "THUNDER_BASTION" });
    queue(state, "SIEGE_BATTERY", { tier: "DREAD_TOWER" });
    expect(pendingSlotUse(state).used).toEqual({ TITANIUM: 4, UMBRITE: 3 });
  });

  it("resolves a fort with no chosen tier as the sim does (the best tier the tech allows)", () => {
    const state = makeState();
    queue(state, "FORT");
    expect(pendingSlotUse(state).used).toEqual({ TITANIUM: 1 });
  });

  it("charges each queued Observatory after the ones owned and queued ahead of it", () => {
    const state = makeState({ CRYSTAL: 20 });
    state.tiles.set("0,5", { x: 0, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", observatory: { ownerId: "me", status: "active" } } as Tile);
    queue(state, "OBSERVATORY");
    queue(state, "OBSERVATORY");
    // One owned: the queued ones cost 2 and 3, and a further one 4.
    const pending = pendingSlotUse(state);
    expect(pending.used).toEqual({ CRYSTAL: 5 });
    expect(slotFitAfterPending(state, "OBSERVATORY", pending)).toEqual({ count: 3, slot: "CRYSTAL" });
  });

  it("spends the Observatory waiver on the first ones in the queue only", () => {
    const state = makeState({ CRYSTAL: 20 });
    withDomainEffect(state, "observatoryCrystalSlotWaiverCount", 1);
    queue(state, "OBSERVATORY");
    queue(state, "OBSERVATORY");
    // The first is waived; the second is the player's second Observatory: 2 CRYSTAL.
    expect(pendingSlotUse(state).used).toEqual({ CRYSTAL: 2 });
  });

  it("spends the fort TITANIUM waiver on the first new forts in the queue only", () => {
    const state = makeState({ TITANIUM: 5 });
    withDomainEffect(state, "fortTitaniumSlotWaiverCount", 1);
    queue(state, "FORT");
    queue(state, "FORT");
    expect(pendingSlotUse(state).used).toEqual({ TITANIUM: 1 });
  });
});

describe("slotFitAfterPending", () => {
  it("says a queued build holds the slot when the server's figures still show it free", () => {
    const state = makeState({ FOOD: 1 });
    queue(state, "VIVARIUM");
    expect(slotFitAfterPending(state, "MANUFACTORY")).toEqual({ count: 0, slot: "FOOD", reason: "FOOD slot held by a queued build" });
  });

  it("gives the plain shortage when no slot was free to begin with", () => {
    const state = makeState({ FOOD: 0 });
    const fit = slotFitAfterPending(state, "MANUFACTORY");
    expect(fit).toMatchObject({ count: 0, slot: "FOOD" });
    expect(fit.reason).toMatch(/^Need a free FOOD slot/);
  });

  it("nets an in-place upgrade against what the tile holds", () => {
    const state = makeState({ TITANIUM: 1 });
    const tile = { x: 1, y: 1, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", fort: { ownerId: "me", status: "active", variant: "FORT" } } as Tile;
    expect(slotFitAfterPending(state, "TITANIUM_BASTION", undefined, "FORT", tile).count).toBe(1);
    expect(slotFitAfterPending(state, "TITANIUM_BASTION").count).toBe(0);
  });
});
