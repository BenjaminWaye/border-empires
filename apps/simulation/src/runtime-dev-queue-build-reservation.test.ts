import { settleWaystationManpowerOverflow } from "./runtime-manpower-ceiling.js";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { devQueueBuildReservationContext, reservedSlotDemandForQueue } from "./runtime-dev-queue-build-reservation.js";
import type { RuntimeStructureCommandContext } from "./runtime-structure-command-handlers.js";

const PLAYER_ID = "player-1";

function makePlayer(overrides: Partial<DomainPlayer> = {}): DomainPlayer {
  return { id: PLAYER_ID, isAi: false, points: 0, manpower: 0, techIds: new Set(), allies: new Set(), ...overrides };
}

function makeTile(overrides: Partial<DomainTileState> = {}): DomainTileState {
  return { x: 5, y: 5, terrain: "LAND", ownerId: PLAYER_ID, ownershipState: "SETTLED", ...overrides };
}

function makeContext(player: DomainPlayer, tile: DomainTileState, supply: Partial<Record<string, number>> = {}) {
  const players = new Map([[PLAYER_ID, player]]);
  const tiles = new Map([[`${tile.x},${tile.y}`, tile]]);
  const zero = { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 };
  const context = {
    players,
    tiles,
    playerManpowerCap: () => 10_000,
    ownedStructureCountForPlayer: () => 0,
    resourceSlotSupplyForPlayer: () => ({ ...zero, ...supply }),
    resourceSlotDemandForPlayer: () => ({ ...zero })
  } as unknown as RuntimeStructureCommandContext;
  return context;
}

describe("estimateDevQueueBuildReservation (via devQueueBuildReservationContext)", () => {
  it("reserves the flat manpower cost for a plain economic structure with no queued competition for its slot", () => {
    const context = makeContext(makePlayer({ manpower: 1000 }), makeTile(), { CRYSTAL: 1 });
    const { estimateBuildReservation } = devQueueBuildReservationContext(context);
    const result = estimateBuildReservation(PLAYER_ID, "OBSERVATORY", 5, 5, { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 });
    expect(result).toEqual({ ok: true, manpowerCost: expect.any(Number), slotRequirements: [{ resource: "CRYSTAL", count: 1 }] });
  });

  it("rejects when the player can't afford the manpower cost", () => {
    const context = makeContext(makePlayer({ manpower: 0 }), makeTile(), { CRYSTAL: 1 });
    const { estimateBuildReservation } = devQueueBuildReservationContext(context);
    const result = estimateBuildReservation(PLAYER_ID, "OBSERVATORY", 5, 5, { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ code: "INSUFFICIENT_MANPOWER" });
  });

  it("rejects when another already-queued entry has claimed the only free slot", () => {
    const context = makeContext(makePlayer({ manpower: 1000 }), makeTile(), { CRYSTAL: 1 });
    const { estimateBuildReservation } = devQueueBuildReservationContext(context);
    const result = estimateBuildReservation(PLAYER_ID, "OBSERVATORY", 5, 5, { FOOD: 0, TITANIUM: 0, CRYSTAL: 1, UMBRITE: 0 });
    expect(result).toMatchObject({ ok: false, code: "INSUFFICIENT_SLOT" });
  });

  // Regression (fast playtest run 6, pt-techtree): Fortification Patterns' third free Fort was refused at the queue
  // with "no free TITANIUM slot for fort", though the build itself would have accepted it.
  it("takes an AFC's free Fort without a Titanium slot, up to its allowance", () => {
    const player = makePlayer({ domainIds: new Set(["afc-bastion-2"]) });
    const context = makeContext(player, makeTile());
    const zero = { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 };
    expect(devQueueBuildReservationContext(context).estimateBuildReservation(PLAYER_ID, "FORT", 5, 5, zero, "FORT")).toEqual({ ok: true, manpowerCost: 0, slotRequirements: [] });
    const full = { ...context, ownedStructureCountForPlayer: () => 3 } as unknown as RuntimeStructureCommandContext;
    expect(devQueueBuildReservationContext(full).estimateBuildReservation(PLAYER_ID, "FORT", 5, 5, zero, "FORT")).toMatchObject({ ok: false, code: "INSUFFICIENT_SLOT" });
  });

  // Regression (PR 3415 review): a free Fort reserves no slot, so the queue handed the last free place out twice.
  it("counts Forts already queued against the free ones", () => {
    const zero = { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 };
    const queueOf = (structureType: string) => ({
      ...makeContext(makePlayer({ domainIds: new Set(["afc-bastion-2"]) }), makeTile()),
      ownedStructureCountForPlayer: () => 2,
      summaryForPlayer: () => ({ devQueue: [{ tileKey: "9,9", x: 9, y: 9, kind: "BUILD", structureType, queuedAt: 0 }] })
    }) as unknown as RuntimeStructureCommandContext;
    expect(devQueueBuildReservationContext(queueOf("FORT")).estimateBuildReservation(PLAYER_ID, "FORT", 5, 5, zero, "FORT")).toMatchObject({ ok: false, code: "INSUFFICIENT_SLOT" });
    expect(devQueueBuildReservationContext(queueOf("OBSERVATORY")).estimateBuildReservation(PLAYER_ID, "FORT", 5, 5, zero, "FORT")).toMatchObject({ ok: true });
  });

  it("applyManpowerReservation deducts and refundManpowerReservation restores, capped at the manpower cap", () => {
    const player = makePlayer({ manpower: 100 });
    const context = makeContext(player, makeTile());
    const { applyManpowerReservation, refundManpowerReservation } = devQueueBuildReservationContext(context);
    applyManpowerReservation(PLAYER_ID, 40);
    expect(player.manpower).toBe(60);
    refundManpowerReservation(PLAYER_ID, 40);
    expect(player.manpower).toBe(100);
    refundManpowerReservation(PLAYER_ID, 50_000);
    expect(player.manpower).toBe(10_000);
  });

  it("gives a player above the cap everything back, even after the overflow allowance shrank while the order waited", () => {
    const player = makePlayer({ manpower: 10_500, waystationManpowerOverflow: 500 });
    const { applyManpowerReservation, refundManpowerReservation } = devQueueBuildReservationContext(makeContext(player, makeTile()));
    const first = applyManpowerReservation(PLAYER_ID, 300);
    const second = applyManpowerReservation(PLAYER_ID, 300);
    expect([first, second]).toEqual([300, 200]);
    settleWaystationManpowerOverflow(player, 10_000);
    refundManpowerReservation(PLAYER_ID, 300, second);
    settleWaystationManpowerOverflow(player, 10_000);
    refundManpowerReservation(PLAYER_ID, 300, first);
    expect(player.manpower).toBe(10_500);
    settleWaystationManpowerOverflow(player, 10_000);
    expect(player.waystationManpowerOverflow).toBe(500);
  });
});

describe("reservedSlotDemandForQueue", () => {
  it("sums reservedSlotRequirements across queue entries", () => {
    const totals = reservedSlotDemandForQueue([
      { reservedSlotRequirements: [{ resource: "TITANIUM", count: 1 }] },
      { reservedSlotRequirements: [{ resource: "TITANIUM", count: 2 }, { resource: "CRYSTAL", count: 1 }] },
      {}
    ]);
    expect(totals).toEqual({ FOOD: 0, TITANIUM: 3, CRYSTAL: 1, UMBRITE: 0 });
  });

  // Regression: a queued Titanium Bastion was rejected ("research the next tier first") when the
  // player's only fortified-walls was a captured copy, though the direct build accepted it.
  it("accepts an explicit tier unlocked only by an installed (captured) tier module", () => {
    const player = makePlayer({ manpower: 10_000, techIds: new Set() });
    const context = makeContext(player, makeTile(), { TITANIUM: 20 });
    context.tiles.set("1,1", makeTile({ x: 1, y: 1, afc: { ownerId: PLAYER_ID, status: "active", modules: ["masonry", "fortified-walls"] } }));
    const { estimateBuildReservation } = devQueueBuildReservationContext(context);
    const zero = { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 };
    expect(estimateBuildReservation(PLAYER_ID, "FORT", 5, 5, zero, "TITANIUM_BASTION")).toMatchObject({ ok: true });
    context.tiles.delete("1,1");
    expect(estimateBuildReservation(PLAYER_ID, "FORT", 5, 5, zero, "TITANIUM_BASTION")).toMatchObject({ ok: false });
  });
});
