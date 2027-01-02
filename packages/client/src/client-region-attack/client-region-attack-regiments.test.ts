// Regression (merge of Attack Region's follow-ups into standing regiments, 2026-12-29): the follow-ups let the manpower
// pool pay, priced a battle in raw manpower, and turned a Light (1:1) attack into a Normal one.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REGIMENTS_MESSAGE_TYPE, REGIMENT_SIZE } from "@border-empires/shared";
import { attackCommitForTarget, attackEffortFloorForTarget } from "../client-attack-commit/client-attack-commit.js";
import { regimentAttackRatio } from "../client-regiments/client-regiments-attack-sheet.js";
import { rememberRegimentBattleOdds, resetRegimentBattleOdds } from "../client-regiments/client-regiments-battle-odds.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { resetParkedAttackCalls } from "../client-regiments/client-regiments-parked-attack.js";
import { findFundedMusterWithinRange } from "../client-muster-attack-gate/client-muster-attack-gate.js";
import { followRegionAttack, stopRegionAttacks, type RegionAttackDeps } from "./client-region-attack.js";
import { plainAttackGate, plainTileRegimentLine, regionRegimentsLine } from "./client-region-attack-regiments.js";

/** Garrisoned enemy tiles at (1,0) and (1,1) beside your flag of `regiments`, with a full manpower pool. */
const world = (regiments: number, effort: number) => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = 5_000;
  state.manpowerCap = 5_000;
  const held = Array.from({ length: regiments }, (_, i) => ({ id: `r${i}`, size: REGIMENT_SIZE }));
  state.tiles.set("0,0", { x: 0, y: 0, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: regiments * REGIMENT_SIZE, mode: "HOLD", updatedAt: 0, regiments: held } } as unknown as Tile);
  for (const y of [0, 1]) state.tiles.set(`1,${y}`, { x: 1, y, terrain: "LAND", ownerId: "foe", ownershipState: "SETTLED" } as Tile);
  const sent: string[] = [];
  const deps: RegionAttackDeps = {
    pickOriginForTarget: () => state.tiles.get("0,0"),
    isTileOwnedByAlly: () => false,
    queueSpecificTargets: (keys) => {
      sent.push(...keys);
      for (const key of keys) {
        const [x = 0, y = 0] = key.split(",").map(Number);
        state.actionQueue.push({ x, y } as (typeof state.actionQueue)[number]);
      }
      return { queuedKeys: keys };
    },
    processActionQueue: () => true
  };
  followRegionAttack(state, { targetKeys: ["1,0", "1,1"], queuedKeys: [], effort }, deps);
  return { state, sent };
};

describe("region attack with regiments on", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] });
  });
  afterEach(() => {
    resetClientRegiments();
    resetRegimentBattleOdds();
    resetParkedAttackCalls();
    vi.useRealTimers();
  });

  it("does not let the manpower pool pay, and says it ran out of regiments", () => {
    const { state, sent } = world(0, 1);
    vi.advanceTimersByTime(6_000);
    expect(sent).toEqual([]);
    expect(state.captureAlert?.detail).toContain("out of regiments");
  });

  it("sends only the attacks the flag has regiments for", () => {
    rememberRegimentBattleOdds("1,0", { units: 2, odds: [{ ratio: 2, regiments: 4, winChance: 0.9 }] });
    const { state, sent } = world(5, 1);
    vi.advanceTimersByTime(1_000);
    expect(sent).toEqual(["1,0"]);
    stopRegionAttacks(state);
  });

  // Six-player playtest 2026-12-29 (pt-predator): agreed to at 96%, fought at 50% by two regiments with 105 between them.
  it("fights its battle before open land, and not with worn regiments while fresh ones can come", () => {
    const { state, sent } = world(2, 0.5);
    state.tiles.set("1,0", { x: 1, y: 0, terrain: "LAND", ownerId: "foe", ownershipState: "FRONTIER" } as Tile);
    vi.advanceTimersByTime(1_000);
    expect(sent[0]).toBe("1,1");
    stopRegionAttacks(state);

    const worn = world(2, 0.5);
    for (const regiment of worn.state.tiles.get("0,0")!.muster!.regiments!) regiment.size = 52;
    worn.state.tiles.get("0,0")!.muster!.amount = 104;
    vi.advanceTimersByTime(3_000);
    expect(worn.sent).toEqual([]);
    vi.advanceTimersByTime(6 * 60_000);
    expect(worn.sent.length).toBeGreaterThan(0);
    stopRegionAttacks(worn.state);
  });

  it("keeps a Light attack at 1:1", () => {
    const { state, sent } = world(2, 0.5);
    vi.advanceTimersByTime(1_000);
    expect(sent).toEqual(["1,0", "1,1"]);
    const tile = state.tiles.get("1,0")!;
    expect(regimentAttackRatio(attackCommitForTarget(state, 1, 0) ?? 0, attackEffortFloorForTarget(tile, state))).toBe(1);
    stopRegionAttacks(state);
  });

  /** `tiles` frontier tiles beside your flag, whose one regiment has `size` strength left, and an AFC to train at. */
  const wornFront = (size: number, manpower: number, tiles = 3) => {
    const state = createInitialState();
    state.me = "me";
    state.manpower = manpower;
    state.manpowerCap = 1_000;
    const muster = { ownerId: "me", amount: size, mode: "HOLD", updatedAt: 0, regiments: [{ id: "r0", homeX: 5, homeY: 5, size }] };
    state.tiles.set("0,0", { x: 0, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster } as unknown as Tile);
    state.tiles.set("5,5", { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", afc: { ownerId: "me", status: "active" } } as unknown as Tile);
    const targets = Array.from({ length: tiles }, (_, y) => `1,${y}`);
    targets.forEach((key, y) => state.tiles.set(key, { x: 1, y, terrain: "LAND", ownerId: "foe", ownershipState: "FRONTIER" } as Tile));
    const queued: string[] = [];
    const messages: Array<Record<string, unknown>> = [];
    const deps: RegionAttackDeps = {
      pickOriginForTarget: () => state.tiles.get("0,0"),
      isTileOwnedByAlly: () => false,
      queueSpecificTargets: (keys) => {
        queued.push(...keys);
        return { queuedKeys: keys };
      },
      processActionQueue: () => true,
      sendGameMessage: (payload) => messages.push(payload as Record<string, unknown>) > 0
    };
    followRegionAttack(state, { targetKeys: targets, queuedKeys: [], effort: 1 }, deps);
    return { state, queued, messages };
  };

  // Playtest 2026-12-29 (pt-predator): "Took 18 of 51 tiles · out of regiments" with hundreds of manpower in the pool.
  it("trains another regiment when the flag's are worn out, and says nothing is over", () => {
    const { state, queued, messages } = wornFront(5, 500, 10);
    vi.advanceTimersByTime(2_000);
    expect(queued).toEqual([]);
    expect(messages).toEqual([{ type: "TRAIN_REGIMENT", x: 5, y: 5, flagX: 0, flagY: 0 }]);
    vi.advanceTimersByTime(20_000);
    expect(state.captureAlert).toBeUndefined();
    // It arrives: the front goes on.
    state.tiles.get("0,0")!.muster!.amount = 155;
    vi.advanceTimersByTime(1_000);
    expect(queued).toHaveLength(10);
    stopRegionAttacks(state);
  });

  // Six-player playtest 2027-01-07 (pt-warlord): "takes about 17 regiments", three stood ready, and one went.
  it("calls the regiments that stand ready as soon as it has a flag, and trains none for it", () => {
    const { state, messages } = wornFront(100, 500, 20);
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: Date.now(), regiments: ["a", "b"].map((id) => ({ id, unitId: "LEVY", homeX: 5, homeY: 5, size: REGIMENT_SIZE, status: "STATIONED" as const })) });
    vi.advanceTimersByTime(1_000);
    expect(messages.map((m) => m.type === "SEND_REGIMENT" ? m.regimentId : m.type).sort()).toEqual(["a", "b"]);
    stopRegionAttacks(state);
  });

  it("waits for a worn regiment to heal when that is enough", () => {
    const { state, queued, messages } = wornFront(5, 500);
    vi.advanceTimersByTime(8_000);
    expect([messages.length, queued.length, state.captureAlert]).toEqual([0, 0, undefined]);
    state.tiles.get("0,0")!.muster!.amount = 20;
    vi.advanceTimersByTime(1_000);
    expect(queued).toEqual(["1,0"]);
    stopRegionAttacks(state);
  });

  it("is over once nothing more can be raised", () => {
    const { state, messages } = wornFront(5, 0);
    vi.advanceTimersByTime(7_000);
    expect(messages).toEqual([]);
    expect(state.captureAlert?.detail).toContain("out of regiments");
  });

  it("gives up after five minutes without a regiment coming", () => {
    const { state } = wornFront(5, 500);
    vi.advanceTimersByTime(5 * 60_000 + 10_000);
    expect(state.captureAlert?.detail).toContain("out of regiments");
  });

  it("says before the attack how many regiments it takes and how far they reach", () => {
    const { state } = wornFront(5, 500);
    stopRegionAttacks(state);
    const costs = (count: number) => Array.from({ length: count }, () => ({ tile: state.tiles.get("1,0")!, commit: 15 }));
    expect(regionRegimentsLine(state, state.tiles.get("0,0"), costs(20))).toMatch(/^Takes about 3 regiments · 1 on the flag, trains 2 for 200 MP · the rest join in /);
    expect(regionRegimentsLine(state, state.tiles.get("0,0"), costs(51))).toBe("Takes about 8 regiments · enough for about 33 of 51 tiles");
  });

  // Six-player playtest 2026-12-29, pt-explorer: "Spends 15 MP", and Attack took 100 for a new regiment.
  it("prices the regiment a plain tile needs first, and only its own cost once one stands on the flag", () => {
    const { state } = wornFront(5, 500);
    stopRegionAttacks(state);
    const cost = { tile: state.tiles.get("1,0")!, commit: 15 };
    expect(plainTileRegimentLine(state, state.tiles.get("0,0"), cost)).toBe("Takes 15 off a regiment · your flag has only 5 left");
    delete state.tiles.get("0,0")!.muster;
    expect(plainTileRegimentLine(state, state.tiles.get("0,0"), cost)).toMatch(/^Takes 15 off a regiment · trains 1 regiment for 100 MP · at the flag in /);
    state.tiles.get("0,0")!.muster = { ownerId: "me", amount: 40, mode: "HOLD", updatedAt: 0, regiments: [{ id: "r0", homeX: 5, homeY: 5, size: 40 }] };
    expect(plainTileRegimentLine(state, state.tiles.get("0,0"), cost)).toBe("Takes 15 off a regiment");
  });

  // Six-player playtest round 18, pt-techtree: "Win 100%" and a lit Attack with 10 manpower and no regiment.
  it("holds Attack on a plain tile while no regiment can be had", () => {
    const { state } = wornFront(5, 500);
    stopRegionAttacks(state);
    const gate = () => plainAttackGate(state, state.tiles.get("0,0"), state.tiles.get("1,0"));
    expect(gate()).toBeUndefined();
    delete state.tiles.get("0,0")!.muster;
    expect(gate()).toBeUndefined();
    state.manpower = 10;
    expect(gate()).toEqual({ reason: "Needs a regiment (100 MP)" });
    expect(plainTileRegimentLine(state, state.tiles.get("0,0"), { tile: state.tiles.get("1,0")!, commit: 15 })).toBe("Takes 15 off a regiment");
  });

  // The cause of "Attack blocked: needs 15 manpower mustered on a flag" for the attack's own tiles.
  it("counts a worn regiment as whole for a battle only: a frontier tile takes its cost off what is left", () => {
    const { state } = wornFront(5, 500);
    stopRegionAttacks(state);
    expect(findFundedMusterWithinRange(state, 0, 0, 15)).toBeUndefined();
    expect(findFundedMusterWithinRange(state, 0, 0, REGIMENT_SIZE)).toBeDefined();
  });
});
