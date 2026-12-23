import { describe, expect, it } from "vitest";
import {
  WAYSTATION_COSMETIC_DROP_CHANCE,
  WAYSTATION_COSMETIC_DROPS_PER_CONTEST,
  WAYSTATION_DROP_COSMETIC_IDS,
  isWaystationDropCosmetic,
  type CosmeticId
} from "@border-empires/shared";

import { createAccountCosmeticsService } from "../account-cosmetics/account-cosmetics-service.js";
import { InMemoryAccountCosmeticsStore } from "../account-cosmetics/account-cosmetics-store.js";
import {
  WAYSTATION_DROP_MAX_ACTIVATION_AGE_MS,
  createWaystationCosmeticDropper,
  decideWaystationDrop,
  waystationDropGrantRef,
  waystationDropRoll,
  waystationsActivatedBy,
  type WaystationActivation,
  type WaystationCosmeticFoundMessage
} from "./waystation-cosmetic-drop.js";

const NOW = 1_800_000_000_000;

/** First activatedAt from `start` whose roll is (or is not) under the drop chance. */
const activationWithRoll = (lucky: boolean, seasonId: string, playerId: string, x: number, y: number, start = NOW): WaystationActivation => {
  for (let activatedAt = start; activatedAt < start + 100_000; activatedAt += 1) {
    const { roll } = waystationDropRoll(seasonId, playerId, { x, y, activatedAt });
    if ((roll < WAYSTATION_COSMETIC_DROP_CHANCE) === lucky) return { x, y, activatedAt };
  }
  throw new Error("no activation found");
};

const waystationDelta = (x: number, y: number, by: string, activatedAt = NOW) => ({
  x,
  y,
  waystationJson: JSON.stringify({ activated: true, activatedByPlayerId: by, activatedAt, grantedEffect: "GOLD", grantedGold: 40 })
});

const setup = (options: { seasonId?: string | undefined; ai?: string[] } = {}) => {
  const store = new InMemoryAccountCosmeticsStore();
  const pushed: Array<{ playerId: string; payload: unknown }> = [];
  const service = createAccountCosmeticsService({ store, broadcastToAll: () => {}, sendToPlayer: (playerId, payload) => pushed.push({ playerId, payload }) });
  const found: Array<{ playerId: string; payload: WaystationCosmeticFoundMessage }> = [];
  let seasonId = "seasonId" in options ? options.seasonId : "s1";
  const dropper = createWaystationCosmeticDropper({
    listGrants: (playerId) => store.listGrants(playerId),
    grant: (playerId, cosmeticId, grantRef) => service.grant(playerId, cosmeticId, grantRef),
    getCurrentSeasonId: async () => seasonId,
    isAiPlayer: (playerId) => (options.ai ?? []).includes(playerId) || playerId.startsWith("ai-"),
    sendToPlayer: (playerId, payload) => found.push({ playerId, payload }),
    now: () => NOW + 1_000
  });
  return { store, pushed, found, dropper, setSeason: (next: string) => { seasonId = next; } };
};

describe("decideWaystationDrop", () => {
  it("guarantees the account's first waystation drop ever, from the pool", () => {
    const unlucky = activationWithRoll(false, "s1", "p1", 3, 4);
    const decision = decideWaystationDrop({ seasonId: "s1", playerId: "p1", ...unlucky, grants: [{ cosmeticId: "flag-high-noble", grantRef: "order-1" }] });
    expect(decision).toMatchObject({ kind: "drop", guaranteed: true, grantRef: "waystation:s1:3,4" });
    expect(decision.kind === "drop" && isWaystationDropCosmetic(decision.cosmeticId)).toBe(true);
  });

  it("drops only on a roll under the chance once the account has had a drop", () => {
    const earlier = [{ cosmeticId: WAYSTATION_DROP_COSMETIC_IDS[0] as CosmeticId, grantRef: "waystation:s0:1,1" }];
    const lucky = activationWithRoll(true, "s1", "p1", 3, 4);
    const unlucky = activationWithRoll(false, "s1", "p1", 3, 4);
    expect(decideWaystationDrop({ seasonId: "s1", playerId: "p1", ...unlucky, grants: earlier })).toEqual({ kind: "skip", reason: "unlucky" });
    expect(decideWaystationDrop({ seasonId: "s1", playerId: "p1", ...lucky, grants: earlier })).toMatchObject({ kind: "drop", guaranteed: false });
  });

  it("rolls about 5% across many activations, the same way every time", () => {
    const earlier = [{ cosmeticId: WAYSTATION_DROP_COSMETIC_IDS[0] as CosmeticId, grantRef: "waystation:s0:1,1" }];
    let drops = 0;
    for (let i = 0; i < 20_000; i += 1) {
      const input = { seasonId: "s1", playerId: `p${i % 97}`, x: i, y: i % 13, activatedAt: NOW + i, grants: earlier };
      const first = decideWaystationDrop(input);
      expect(decideWaystationDrop(input)).toEqual(first);
      if (first.kind === "drop") drops += 1;
    }
    expect(drops / 20_000).toBeGreaterThan(0.04);
    expect(drops / 20_000).toBeLessThan(0.06);
  });

  it("never gives a cosmetic the account owns, and nothing when it owns the whole pool", () => {
    const allButLast = WAYSTATION_DROP_COSMETIC_IDS.slice(0, -1).map((cosmeticId) => ({ cosmeticId, grantRef: "order-1" }));
    const decision = decideWaystationDrop({ seasonId: "s1", playerId: "p1", x: 1, y: 2, activatedAt: NOW, grants: allButLast });
    expect(decision).toMatchObject({ kind: "drop", cosmeticId: WAYSTATION_DROP_COSMETIC_IDS.at(-1) });
    const all = WAYSTATION_DROP_COSMETIC_IDS.map((cosmeticId) => ({ cosmeticId, grantRef: "order-1" }));
    expect(decideWaystationDrop({ seasonId: "s1", playerId: "p1", x: 1, y: 2, activatedAt: NOW, grants: all })).toEqual({ kind: "skip", reason: "pool_owned" });
  });

  it("stops at the per-contest cap and starts again in the next contest", () => {
    expect(WAYSTATION_COSMETIC_DROPS_PER_CONTEST).toBe(2);
    const twoThisContest = [
      { cosmeticId: WAYSTATION_DROP_COSMETIC_IDS[0] as CosmeticId, grantRef: waystationDropGrantRef("s1", 1, 1) },
      { cosmeticId: WAYSTATION_DROP_COSMETIC_IDS[1] as CosmeticId, grantRef: waystationDropGrantRef("s1", 2, 2) }
    ];
    const lucky = activationWithRoll(true, "s1", "p1", 3, 4);
    expect(decideWaystationDrop({ seasonId: "s1", playerId: "p1", ...lucky, grants: twoThisContest })).toEqual({ kind: "skip", reason: "contest_cap" });
    const luckyNext = activationWithRoll(true, "s2", "p1", 3, 4);
    expect(decideWaystationDrop({ seasonId: "s2", playerId: "p1", ...luckyNext, grants: twoThisContest })).toMatchObject({ kind: "drop" });
  });

  it("skips a waystation that already dropped for this account", () => {
    const grants = [{ cosmeticId: WAYSTATION_DROP_COSMETIC_IDS[0] as CosmeticId, grantRef: waystationDropGrantRef("s1", 3, 4) }];
    expect(decideWaystationDrop({ seasonId: "s1", playerId: "p1", x: 3, y: 4, activatedAt: NOW, grants })).toEqual({ kind: "skip", reason: "already_dropped_here" });
  });
});

describe("waystationsActivatedBy", () => {
  it("finds only waystations this player opened", () => {
    const deltas = [
      waystationDelta(1, 1, "p1"),
      waystationDelta(2, 2, "p2"),
      { x: 3, y: 3, waystationJson: JSON.stringify({ activated: false }) },
      { x: 4, y: 4, waystationJson: "not json activatedByPlayerId" },
      { x: 5, y: 5 }
    ];
    expect(waystationsActivatedBy("p1", deltas)).toEqual([{ x: 1, y: 1, activatedAt: NOW }]);
  });
});

describe("createWaystationCosmeticDropper", () => {
  it("grants the first drop, tells the player, and pushes their cosmetics", async () => {
    const { store, found, pushed, dropper } = setup();
    dropper.onTileDeltas("p1", [waystationDelta(3, 4, "p1")]);
    await dropper.idle();
    const grants = await store.listGrants("p1");
    expect(grants).toHaveLength(1);
    expect(grants[0]?.grantRef).toBe("waystation:s1:3,4");
    expect(found).toEqual([{ playerId: "p1", payload: { type: "COSMETIC_FOUND", cosmeticId: grants[0]?.cosmeticId, x: 3, y: 4 } }]);
    expect(pushed.map((entry) => (entry.payload as { type: string }).type)).toEqual(["COSMETICS_STATE"]);
  });

  it("grants once for duplicate and replayed copies of the same activation", async () => {
    const { store, found, dropper } = setup();
    const delta = waystationDelta(3, 4, "p1");
    dropper.onTileDeltas("p1", [delta]);
    dropper.onTileDeltas("p1", [delta]);
    await dropper.idle();
    // A fresh dropper (gateway restart) sees the same activation again.
    const restarted = createWaystationCosmeticDropper({
      listGrants: (playerId) => store.listGrants(playerId),
      grant: async () => { throw new Error("must not grant twice"); },
      getCurrentSeasonId: async () => "s1",
      isAiPlayer: () => false,
      sendToPlayer: () => { throw new Error("must not announce twice"); },
      now: () => NOW + 1_000
    });
    expect(await restarted.handleActivation("p1", { x: 3, y: 4, activatedAt: NOW })).toEqual({ kind: "skip", reason: "already_dropped_here" });
    expect(await store.listGrants("p1")).toHaveLength(1);
    expect(found).toHaveLength(1);
  });

  it("ignores other players' activations in a viewer's batch", async () => {
    const { store, found, dropper } = setup();
    dropper.onTileDeltas("viewer", [waystationDelta(3, 4, "p1")]);
    await dropper.idle();
    expect(await store.listGrants("viewer")).toEqual([]);
    expect(await store.listGrants("p1")).toEqual([]);
    expect(found).toEqual([]);
  });

  it("never drops for an AI House", async () => {
    const { store, found, dropper } = setup({ ai: ["barbarian-7"] });
    dropper.onTileDeltas("ai-3", [waystationDelta(3, 4, "ai-3")]);
    dropper.onTileDeltas("barbarian-7", [waystationDelta(5, 6, "barbarian-7")]);
    expect(await dropper.handleActivation("ai-3", { x: 3, y: 4, activatedAt: NOW })).toBeUndefined();
    await dropper.idle();
    expect(await store.listGrants("ai-3")).toEqual([]);
    expect(await store.listGrants("barbarian-7")).toEqual([]);
    expect(found).toEqual([]);
  });

  it("does not act on an old activation (a later delta of an opened tile)", async () => {
    const { store, dropper } = setup();
    dropper.onTileDeltas("p1", [waystationDelta(3, 4, "p1", NOW - WAYSTATION_DROP_MAX_ACTIVATION_AGE_MS)]);
    await dropper.idle();
    expect(await store.listGrants("p1")).toEqual([]);
  });

  it("drops nothing while the contest is unknown", async () => {
    const { store, dropper } = setup({ seasonId: undefined });
    dropper.onTileDeltas("p1", [waystationDelta(3, 4, "p1")]);
    await dropper.idle();
    expect(await store.listGrants("p1")).toEqual([]);
  });

  // Regression (PR #3332 review): a passing failure to learn the contest left
  // the activation remembered as handled, so the guaranteed first drop was
  // lost for good. The next copy of the same activation must still drop.
  it("still drops on a later copy of an activation first seen while the contest was unknown", async () => {
    const { store, found, dropper, setSeason } = setup({ seasonId: undefined });
    const delta = waystationDelta(3, 4, "p1");
    dropper.onTileDeltas("p1", [delta]);
    await dropper.idle();
    setSeason("s1");
    dropper.onTileDeltas("p1", [delta]);
    await dropper.idle();
    expect((await store.listGrants("p1")).map((grant) => grant.grantRef)).toEqual(["waystation:s1:3,4"]);
    expect(found).toHaveLength(1);
  });

  it("keeps to the contest cap when lucky opens arrive together", async () => {
    const { store, found, dropper } = setup();
    // The first open is guaranteed; then three lucky ones at once.
    dropper.onTileDeltas("p1", [waystationDelta(1, 1, "p1")]);
    const lucky = [activationWithRoll(true, "s1", "p1", 10, 10), activationWithRoll(true, "s1", "p1", 11, 11), activationWithRoll(true, "s1", "p1", 12, 12)];
    dropper.onTileDeltas("p1", lucky.map((activation) => waystationDelta(activation.x, activation.y, "p1", activation.activatedAt)));
    await dropper.idle();
    expect((await store.listGrants("p1")).length).toBe(WAYSTATION_COSMETIC_DROPS_PER_CONTEST);
    expect(found).toHaveLength(WAYSTATION_COSMETIC_DROPS_PER_CONTEST);
  });

  it("drops nothing once the account owns the whole pool", async () => {
    const { store, found, dropper } = setup();
    for (const id of WAYSTATION_DROP_COSMETIC_IDS) await store.grant("p1", id, "order-1");
    dropper.onTileDeltas("p1", [waystationDelta(3, 4, "p1")]);
    await dropper.idle();
    expect(found).toEqual([]);
    expect((await store.listGrants("p1")).every((grant) => grant.grantRef === "order-1")).toBe(true);
  });
});
