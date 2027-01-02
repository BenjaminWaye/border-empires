import { afterEach, describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { MUSTER_STALE_MS, REGIMENT_MARCH_MS_PER_TILE, REGIMENT_SIZE, REGIMENT_TRAIN_MS, type FlagRegiment } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";
import { consumeOriginMuster } from "../runtime-combat-resolution.js";

// Owner 2026-12-23: "I want to see the health of each regiment on the flag". A regiment that reaches a flag stays a
// regiment there with its own strength; an attack's losses come off the ones it sent; Disband walks them home.
const humanPlayer = (id: string, manpower = 1_000) => ({
  id, isAi: false, points: 1_000, manpower, manpowerUpdatedAt: 1_000, techIds: new Set<string>(), domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 }, techRootId: "rewrite-local", allies: new Set<string>()
});

const town: DomainTileState = { x: 10, y: 10, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "CITY" } };
const flagAt = (amount: number, regiments?: FlagRegiment[]): DomainTileState => ({
  x: 13, y: 10, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED",
  muster: { ownerId: "p1", amount, mode: "HOLD", setAt: 1_000, updatedAt: 1_000, ...(regiments ? { regiments } : {}) }
});

const previousFlag = process.env["REGIMENTS_ENABLED"];
afterEach(() => {
  if (previousFlag === undefined) delete process.env["REGIMENTS_ENABLED"];
  else process.env["REGIMENTS_ENABLED"] = previousFlag;
});

const build = (flag: DomainTileState, manpower?: number, extra: DomainTileState[] = []) => {
  process.env["REGIMENTS_ENABLED"] = "true";
  let now = 1_000;
  const seen: SimulationEvent[] = [];
  const runtime = new SimulationRuntime({ now: () => now, initialPlayers: new Map([["p1", humanPlayer("p1", manpower)]]), seedTiles: new Map(), initialState: { tiles: [town, flag, ...extra], activeLocks: [] } });
  runtime.onEvent((event) => seen.push(event));
  let seq = 0;
  const submit = async (type: string, payload: Record<string, unknown>) => {
    seq += 1;
    runtime.submitCommand({ commandId: `c${seq}`, sessionId: "s1", playerId: "p1", clientSeq: seq, issuedAt: now, type, payloadJson: JSON.stringify(payload) });
    await new Promise((resolve) => setTimeout(resolve, 0));
    return seen.find((event) => "commandId" in event && event.commandId === `c${seq}` && (event.eventType === "COMMAND_RESOLVED" || event.eventType === "COMMAND_REJECTED"));
  };
  const player = () => runtime.exportState().players.find((entry) => entry.id === "p1");
  const flagMuster = () => {
    const json = runtime.exportState().tiles.find((tile) => tile.x === 13 && tile.y === 10)?.musterJson;
    return json ? (JSON.parse(json) as { amount: number; regiments?: FlagRegiment[] }) : undefined;
  };
  return { runtime, submit, player, flagMuster, advance: (ms: number) => (now += ms) };
};

describe("regiments on a flag", () => {
  it("stay regiments when they join it", async () => {
    const t = build(flagAt(0));
    await t.submit("TRAIN_REGIMENT", { x: 10, y: 10 });
    t.runtime.tickSideTickers(t.advance(REGIMENT_TRAIN_MS));
    const id = t.player()!.regiments![0]!.id;
    await t.submit("SEND_REGIMENT", { regimentId: id, x: 13, y: 10 });
    t.runtime.tickSideTickers(t.advance(3 * REGIMENT_MARCH_MS_PER_TILE));
    expect(t.flagMuster()).toMatchObject({ amount: REGIMENT_SIZE, regiments: [{ id, homeX: 10, homeY: 10, size: REGIMENT_SIZE }] });
  });

  it("walk home at their strength on Disband; only the rest returns to the pool", async () => {
    // An empty pool, so the refund isn't capped.
    const t = build(flagAt(200, [{ id: "hurt", homeX: 10, homeY: 10, size: 64 }, { id: "whole", homeX: 10, homeY: 10, size: 100 }]), 0);
    const before = t.player()!.manpower;
    expect(await t.submit("CLEAR_MUSTER", { x: 13, y: 10 })).toMatchObject({ eventType: "COMMAND_RESOLVED" });
    expect(t.flagMuster()).toBeUndefined();
    // 200 on the flag, 164 of it in the two regiments: 36 to the pool.
    expect(t.player()!.manpower).toBeCloseTo(before + 36, 5);
    expect(t.player()!.regiments).toEqual([
      expect.objectContaining({ id: "hurt", size: 64, status: "MARCHING", targetX: 10, targetY: 10, returning: true }),
      expect.objectContaining({ id: "whole", size: 100, status: "MARCHING", returning: true })
    ]);
    t.runtime.tickSideTickers(t.advance(3 * REGIMENT_MARCH_MS_PER_TILE));
    expect(t.player()!.regiments!.map((regiment) => [regiment.id, regiment.status, regiment.size])).toEqual([["hurt", "STATIONED", 64], ["whole", "STATIONED", 100]]);
  });

  it("stay on the flag when it gets new orders", async () => {
    // Playtest 2026-12-27: Take towns on a flag of seven turned them into a nameless 577 manpower ("No regiments").
    const regiments = [{ id: "a", homeX: 10, homeY: 10, size: 64 }, { id: "b", homeX: 10, homeY: 10, size: 100 }];
    const t = build(flagAt(164, regiments));
    expect(await t.submit("SET_MUSTER", { x: 13, y: 10, mode: "ADVANCE", commitManpower: 30, focus: "TOWNS" })).toMatchObject({ eventType: "COMMAND_RESOLVED" });
    expect(t.flagMuster()).toMatchObject({ mode: "ADVANCE", amount: 164, regiments });
  });

  it("walk home when the flag goes stale", () => {
    // Owner 2026-12-25: a flag that goes stale sends its regiments home, not into the pool.
    // A second, fresh flag: the tick only looks at a House with a live flag.
    const fresh: DomainTileState = { x: 11, y: 10, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", muster: { ownerId: "p1", amount: 0, mode: "HOLD", setAt: MUSTER_STALE_MS, updatedAt: MUSTER_STALE_MS } };
    const t = build(flagAt(200, [{ id: "hurt", homeX: 10, homeY: 10, size: 64 }, { id: "whole", homeX: 10, homeY: 10, size: 100 }]), 0, [fresh]);
    t.runtime.tickMuster(t.advance(MUSTER_STALE_MS + 1));
    expect(t.flagMuster()).toBeUndefined();
    expect(t.player()!.regiments).toEqual([
      expect.objectContaining({ id: "hurt", size: 64, status: "MARCHING", returning: true }),
      expect.objectContaining({ id: "whole", size: 100, status: "MARCHING", returning: true })
    ]);
  });

  it("walk home when the House's only flag goes stale", () => {
    // A House whose flags were all stale used to keep them forever: the tick skipped Houses with no live flag.
    const t = build(flagAt(164, [{ id: "hurt", homeX: 10, homeY: 10, size: 64 }, { id: "whole", homeX: 10, homeY: 10, size: 100 }]), 0);
    t.runtime.tickMuster(t.advance(MUSTER_STALE_MS + 1));
    expect(t.flagMuster()).toBeUndefined();
    expect(t.player()!.regiments!.map((regiment) => [regiment.id, regiment.status])).toEqual([["hurt", "MARCHING"], ["whole", "MARCHING"]]);
  });

  it("can be sent home one at a time; the flag keeps the rest", async () => {
    // Owner 2026-12-25: send one regiment home from the flag, not only all of them by Disband.
    const t = build(flagAt(236, [{ id: "hurt", homeX: 10, homeY: 10, size: 64 }, { id: "whole", homeX: 10, homeY: 10, size: 100 }]), 0);
    expect(await t.submit("SEND_REGIMENT", { regimentId: "hurt", x: 13, y: 10 })).toMatchObject({ eventType: "COMMAND_RESOLVED" });
    expect(t.flagMuster()).toMatchObject({ amount: 172, regiments: [{ id: "whole", size: 100 }] });
    expect(t.player()!.regiments).toEqual([expect.objectContaining({ id: "hurt", size: 64, status: "MARCHING", targetX: 10, targetY: 10, returning: true })]);
    t.runtime.tickSideTickers(t.advance(3 * REGIMENT_MARCH_MS_PER_TILE));
    expect(t.player()!.regiments!.map((regiment) => [regiment.id, regiment.status])).toEqual([["hurt", "STATIONED"]]);
  });

  // Review 2026-12-25: player regiments come from the checkpoint, flags replay forward with their tiles, so a
  // regiment that reached a flag after the checkpoint came back twice: on the flag and still marching there.
  it("come back once after a restart, on the flag", () => {
    const t = build(flagAt(100, [{ id: "dup", homeX: 10, homeY: 10, size: 100 }]));
    const saved = t.runtime.exportSnapshotSections().initialState;
    const marching = { id: "dup", homeX: 10, homeY: 10, size: 100, status: "MARCHING" as const, targetX: 13, targetY: 10, departedAt: 1_000, arrivesAt: 5_000 };
    const keep = { id: "home", homeX: 10, homeY: 10, size: 100, status: "STATIONED" as const };
    const players = saved.players!.map((player) => (player.id === "p1" ? { ...player, regiments: [marching, keep] } : player));
    const restarted = new SimulationRuntime({ now: () => 2_000, seedTiles: new Map(), initialState: { ...saved, players } });
    expect(restarted.exportState().players.find((player) => player.id === "p1")?.regiments?.map((regiment) => regiment.id)).toEqual(["home"]);
  });

  it("survive a snapshot round trip", () => {
    const t = build(flagAt(164, [{ id: "hurt", homeX: 10, homeY: 10, size: 64 }, { id: "whole", homeX: 10, homeY: 10, size: 100 }]));
    const restarted = new SimulationRuntime({ now: () => 2_000, seedTiles: new Map(), initialState: t.runtime.exportSnapshotSections().initialState });
    const json = restarted.exportState().tiles.find((tile) => tile.x === 13 && tile.y === 10)?.musterJson;
    expect(JSON.parse(json ?? "{}").regiments).toEqual([{ id: "hurt", homeX: 10, homeY: 10, size: 64 }, { id: "whole", homeX: 10, homeY: 10, size: 100 }]);
  });
});

describe("an attack from a flag with regiments", () => {
  const context = (tile: DomainTileState) => {
    const tiles = new Map([["13,10", tile]]);
    return { tiles, now: () => 5_000, replaceTileState: (key: string, next: DomainTileState) => void tiles.set(key, next), emitEvent: () => undefined, tileDeltaFromState: (next: DomainTileState) => ({ x: next.x, y: next.y }) as never };
  };

  it("takes its losses off the regiments it sent", () => {
    const ctx = context(flagAt(300, [{ id: "a", homeX: 10, homeY: 10, size: 100 }, { id: "b", homeX: 10, homeY: 10, size: 100 }, { id: "c", homeX: 10, homeY: 10, size: 100 }]));
    // 2 regiments sent (200), 48 lost in the battle.
    consumeOriginMuster(ctx, "13,10", "p1", 48, 200);
    expect(ctx.tiles.get("13,10")?.muster).toMatchObject({ amount: 252, regiments: [{ id: "a", size: 76 }, { id: "b", size: 76 }, { id: "c", size: 100 }] });
  });

  it("loses the regiment a lost single roll spends", () => {
    const ctx = context(flagAt(100, [{ id: "a", homeX: 10, homeY: 10, size: 100 }]));
    consumeOriginMuster(ctx, "13,10", "p1", 100, 100);
    expect(ctx.tiles.get("13,10")?.muster).toMatchObject({ amount: 0 });
    expect(ctx.tiles.get("13,10")?.muster?.regiments).toBeUndefined();
  });
});
