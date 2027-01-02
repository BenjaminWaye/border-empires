// @vitest-environment happy-dom
// Six-player playtest 2026-12-29: Attack from a flag with no regiments sent nobody and was dropped after five minutes.
import { REGIMENTS_MESSAGE_TYPE, REGIMENT_SIZE, type FlagRegiment, type RegimentState } from "@border-empires/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_REQUEUES, requeueUnfundedAttack } from "../client-attack-requeue/client-attack-requeue.js";
import { keepAttackPreviewAlive } from "../client-attack-preview-keepalive-ticker/client-attack-preview-keepalive-ticker.js";
import { hideEffortConfirmSheet } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { processPendingMusterAttacks } from "../client-queue-logic/client-queue-logic.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { regimentBattleOddsFor, rememberRegimentBattleOdds, resetRegimentBattleOdds } from "./client-regiments-battle-odds.js";
import { regimentCallGate, regimentCallLine, regimentCallPlan } from "./client-regiments-call-plan.js";
import { CALL_LOST_MS, CALL_RETRY_MS, ODDS_WAIT_MS, resetParkedAttackCalls } from "./client-regiments-parked-attack.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

const NOW = 1_000_000;
const TOWN = { x: 0, y: 0 };
const FLAG = { x: 5, y: 0 };
const regiment = (id: string, extra: Partial<RegimentState> = {}): RegimentState =>
  ({ id, unitId: "LEVY", size: REGIMENT_SIZE, status: "STATIONED", homeX: TOWN.x, homeY: TOWN.y, ...extra }) as RegimentState;
const push = (regiments: RegimentState[], extra: Record<string, unknown> = {}): void => {
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: Date.now(), regiments, ...extra });
};
/** Normal takes 4: the garrison and one regiment defend. */
const battle = (winChance: number, regiments = 4) => ({ units: 2, odds: [{ ratio: 1, regiments: 2, winChance: 0.1 }, { ratio: 2, regiments, winChance }] });

/** Your flag at (5,0) beside a rival's garrisoned (6,0), a big town at home, and one attack waiting. */
const world = (onFlag = 0, manpower = 1_000) => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = manpower;
  state.manpowerCap = 2_000;
  state.tiles.set("0,0", { ...TOWN, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "METROPOLIS" } } as unknown as Tile);
  state.tiles.set("6,0", { x: 6, y: 0, terrain: "LAND", ownerId: "foe", ownershipState: "SETTLED" } as Tile);
  const stand = (count: number): void => {
    const regiments: FlagRegiment[] = Array.from({ length: count }, (_, i) => ({ id: `f${i}`, homeX: TOWN.x, homeY: TOWN.y, size: REGIMENT_SIZE }));
    state.tiles.set("5,0", { ...FLAG, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: count * REGIMENT_SIZE, mode: "HOLD", updatedAt: 0, regiments } } as Tile);
  };
  stand(onFlag);
  state.pendingMusterAttacks.push({ targetX: 6, targetY: 0, fromX: 5, fromY: 0, musterTileKey: "5,0", queuedAt: Date.now() });
  const sendGameMessage = vi.fn((_payload: unknown) => true);
  const pushFeed = vi.fn();
  const tick = (): void => processPendingMusterAttacks(state, {
    keyFor: (x, y) => `${x},${y}`, isAdjacent: (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by)) === 1, pushFeed, sendGameMessage
  });
  const sent = (type: string) => sendGameMessage.mock.calls.map(([payload]) => payload as { type: string }).filter((payload) => payload.type === type);
  return { state, stand, tick, sent, pushFeed, sendGameMessage };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetParkedAttackCalls();
});
afterEach(() => {
  hideEffortConfirmSheet();
  resetClientRegiments();
  resetRegimentBattleOdds();
  vi.useRealTimers();
});

describe("an attack waiting on its flag", () => {
  it("calls the waiting regiments and trains the rest, once", () => {
    push([regiment("a")]);
    rememberRegimentBattleOdds("6,0", battle(0.8));
    const { state, tick, sent } = world();
    tick();
    tick();
    expect(sent("SEND_REGIMENT")).toEqual([{ type: "SEND_REGIMENT", regimentId: "a", x: 5, y: 0 }]);
    expect(sent("TRAIN_REGIMENT")).toEqual(Array.from({ length: 3 }, () => ({ type: "TRAIN_REGIMENT", x: 0, y: 0, flagX: 5, flagY: 0 })));
    expect(state.actionQueue).toEqual([]);
    // The server has them on the way: nothing more is asked for, however long they take.
    push([regiment("a", { status: "MARCHING", targetX: 5, targetY: 0, arrivesAt: NOW + 5_000 }), ...["b", "c", "d"].map((id) => regiment(id, { status: "TRAINING", readyAt: NOW + 60_000, forFlagX: 5, forFlagY: 0 }))]);
    for (let i = 0; i < 6; i += 1) {
      vi.advanceTimersByTime(60_000);
      tick();
    }
    expect(sent("TRAIN_REGIMENT")).toHaveLength(3);
    expect(state.pendingMusterAttacks).toHaveLength(1);
  });

  // Six-player playtest 2027-01-01 (pt-explorer): "trains 1 for 100 MP" trained seven while the server was slow.
  it("orders nothing twice while the server hasn't answered, and again once the order must be lost", () => {
    push([]);
    rememberRegimentBattleOdds("6,0", battle(0.8));
    const { tick, sent } = world(3);
    for (let i = 0; i < 8; i += 1) {
      tick();
      vi.advanceTimersByTime(CALL_RETRY_MS);
    }
    expect(sent("TRAIN_REGIMENT")).toHaveLength(1);
    vi.advanceTimersByTime(CALL_LOST_MS);
    tick();
    expect(sent("TRAIN_REGIMENT")).toHaveLength(2);
  });

  it("attacks only when all of them have arrived", () => {
    push([]);
    rememberRegimentBattleOdds("6,0", battle(0.8));
    const { state, stand, tick } = world(3);
    tick();
    expect(state.actionQueue).toEqual([]);
    stand(4);
    tick();
    expect(state.actionQueue).toEqual([{ x: 6, y: 0 }]);
    expect(state.pendingMusterAttacks).toEqual([]);
  });

  it("counts a worn regiment as a whole one, as the server does", () => {
    push([]);
    rememberRegimentBattleOdds("6,0", battle(0.8));
    const { state, tick } = world(4);
    state.tiles.get("5,0")!.muster!.amount = 310;
    tick();
    expect(state.actionQueue).toEqual([{ x: 6, y: 0 }]);
  });

  it("asks for the rest when the first call fell short of manpower", () => {
    push([]);
    rememberRegimentBattleOdds("6,0", battle(0.8));
    const { state, tick, sent } = world(0, 100);
    tick();
    expect(sent("TRAIN_REGIMENT")).toHaveLength(1);
    push([regiment("a", { status: "TRAINING", readyAt: NOW + 60_000, forFlagX: 5, forFlagY: 0 })]);
    state.manpower = 300;
    vi.advanceTimersByTime(CALL_RETRY_MS);
    tick();
    expect(sent("TRAIN_REGIMENT")).toHaveLength(4);
  });

  it("asks nothing of a House that can't pay its regiments", () => {
    push([regiment("a")], { unpaid: true });
    const { tick, sent } = world();
    tick();
    expect(sent("SEND_REGIMENT")).toEqual([]);
  });

  it("asks again when the odds fell while they marched, and calls it off on Cancel", () => {
    push([]);
    rememberRegimentBattleOdds("6,0", battle(0.8));
    const { state, stand, tick, pushFeed } = world(3);
    tick();
    rememberRegimentBattleOdds("6,0", battle(0.45));
    stand(4);
    tick();
    expect(state.actionQueue).toEqual([]);
    expect(document.querySelector(".effort-confirm-card")?.textContent).toContain("Odds fell from 80% to 45%");
    document.querySelector<HTMLButtonElement>("[data-effort-cancel]")?.click();
    expect(state.pendingMusterAttacks).toEqual([]);
    expect(pushFeed).toHaveBeenLastCalledWith("Attack on (6, 0) called off", "combat", "info");
  });

  it("goes on the worse odds once the player says Attack", () => {
    push([]);
    rememberRegimentBattleOdds("6,0", battle(0.8));
    const { state, stand, tick } = world(3);
    tick();
    rememberRegimentBattleOdds("6,0", battle(0.45));
    stand(4);
    tick();
    document.querySelector<HTMLButtonElement>("[data-effort-go]")?.click();
    tick();
    expect(state.actionQueue).toEqual([{ x: 6, y: 0 }]);
  });

  it("waits a moment for the size of a battle it doesn't know, never for good", () => {
    push([]);
    const { state, tick } = world(4);
    tick();
    expect(state.actionQueue).toEqual([]);
    vi.advanceTimersByTime(ODDS_WAIT_MS);
    tick();
    expect(state.actionQueue).toEqual([{ x: 6, y: 0 }]);
  });

  it("keeps its target's preview fresh with no menu open", () => {
    push([]);
    const { state } = world();
    const requestAttackPreviewForTarget = vi.fn();
    keepAttackPreviewAlive(state, { isTileOwnedByAlly: () => false, attackPreviewIsStaleForTarget: () => true, requestAttackPreviewForTarget, effortSheetTargetKey: () => undefined });
    expect(requestAttackPreviewForTarget).toHaveBeenCalledWith(state.tiles.get("6,0"));
  });

  it("goes back to waiting when the server finds too few regiments, unless they are unpaid", () => {
    push([]);
    rememberRegimentBattleOdds("6,0", battle(0.8, 2));
    const { state, sendGameMessage, pushFeed } = world(2);
    state.pendingMusterAttacks = [];
    const refuse = (): boolean => {
      state.actionCurrent = { x: 6, y: 0, commandId: "c1", actionType: "ATTACK" } as unknown as NonNullable<typeof state.actionCurrent>;
      state.musterTransitByCommand.set("c1", { musterX: 5, musterY: 0, marchToX: 5, marchToY: 0, targetX: 6, targetY: 0, transitStartAt: 0, transitEndsAt: 0, manpower: 200 });
      return requeueUnfundedAttack(state, "INSUFFICIENT_REGIMENTS", {
        keyFor: (x, y) => `${x},${y}`, sendGameMessage, pushFeed, clearOptimisticTileState: () => {}, clearLateFrontierAck: () => {}, processActionQueue: () => {}, renderHud: () => {}
      });
    };
    expect(refuse()).toBe(true);
    expect(state.pendingMusterAttacks).toHaveLength(1);
    expect(regimentBattleOddsFor("6,0")).toBeUndefined();
    push([], { unpaid: true });
    expect(refuse()).toBe(false);
    expect(MAX_REQUEUES).toBeGreaterThan(0);
  });
});

describe("what a sheet says about the regiments it calls", () => {
  it("names the ones called, trained and on the way, and when the last is here", () => {
    push([regiment("a"), regiment("b", { status: "MARCHING", targetX: 5, targetY: 0, arrivesAt: NOW + 2_000 })]);
    const { state } = world(1);
    const plan = regimentCallPlan(state, FLAG, 4, NOW);
    expect(plan).toMatchObject({ here: 1, bound: 1, missing: 0 });
    expect(regimentCallLine(plan)).toMatch(/^1 regiment on the flag, 1 on the way, calls 1, trains 1 for 100 MP · the rest join in 1m \d+s$/);
    expect(regimentCallGate(plan)).toBeUndefined();
    expect(regimentCallLine(regimentCallPlan(state, FLAG, 1, NOW))).toBe("1 of 1 regiment fights");
  });

  // Round 19 (pt-predator): "the rest join in 20s" with the other two over a minute off.
  it("gives the time of the last one it counts as on the way, also when fewer are needed", () => {
    const coming = (id: string, ms: number) => regiment(id, { status: "MARCHING", targetX: 5, targetY: 0, arrivesAt: NOW + ms });
    push([coming("a", 20_000), coming("b", 130_000)]);
    const plan = regimentCallPlan(world(1).state, FLAG, 2, NOW);
    expect(plan.readyInMs).toBe(20_000);
    expect(regimentCallLine(plan)).toBe("1 regiment on the flag, 2 on the way · the rest join in 2m 10s");
  });

  it("holds Go with what it can raise", () => {
    push([regiment("a")]);
    const { state } = world(0, 150);
    expect(regimentCallGate(regimentCallPlan(state, FLAG, 4, NOW))?.reason).toBe("Needs 4 regiments. You can raise 2 (100 MP each).");
  });

  it("counts the ones in training, whatever the pool holds", () => {
    push([regiment("a", { status: "TRAINING", readyAt: NOW + 60_000 })]);
    const { state } = world(1, 0);
    const plan = regimentCallPlan(state, FLAG, 2, NOW);
    expect(plan).toMatchObject({ here: 1, inTraining: 1, missing: 0 });
    expect(regimentCallLine(plan)).toMatch(/^1 regiment on the flag, plus 1 in training · the rest join in 1m \d+s$/);
  });

  it("leaves a fort's guards and training yard alone", () => {
    push([regiment("guard", { homeX: 4, homeY: 0 })]);
    const { state } = world();
    state.tiles.get("0,0")!.town = undefined as never;
    state.tiles.set("4,0", { x: 4, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", fort: { ownerId: "me", status: "active", variant: "FORT" } } as unknown as Tile);
    expect(regimentCallPlan(state, FLAG, 1, NOW)).toMatchObject({ call: [], train: [], missing: 1 });
  });
});
