import { REGIMENTS_MESSAGE_TYPE, type WaypointPlan } from "@border-empires/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberRegimentBattleOdds, resetRegimentBattleOdds } from "../client-regiments/client-regiments-battle-odds.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { createInitialState } from "../client-state/client-state.js";
import { confirmWaypointAttacks } from "./client-waypoint-attack-confirm.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const step = (x: number) => ({ origin: { x: x - 1, y: 0 }, target: { x, y: 0 }, action: "ATTACK", durationMs: 1, goldCost: 0, manpowerCost: 15, manpowerMin: 15 });
const plan = { steps: [step(1), step(2)], attackCount: 2, totalManpower: 370, reachable: true } as unknown as WaypointPlan;

const world = (manpower: number) => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = manpower;
  state.tiles.set("0,0", { x: 0, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { name: "Home", type: "MARKET", populationTier: "GREAT_CITY" } } as never);
  state.tiles.set("1,0", { x: 1, y: 0, terrain: "LAND", ownerId: "ai-3", ownershipState: "FRONTIER" } as never);
  state.tiles.set("2,0", { x: 2, y: 0, terrain: "LAND", ownerId: "ai-3", ownershipState: "SETTLED" } as never);
  return state;
};
const answer = (regiments: number, winChance: number): void => rememberRegimentBattleOdds("2,0", { units: regiments / 2, odds: [{ ratio: 2, regiments, winChance }] });
const asked = async (manpower: number, reply?: () => void) => {
  const show = vi.fn().mockReturnValue(true);
  const send = vi.fn(() => { reply?.(); return true; });
  confirmWaypointAttacks(plan, world(manpower), keyFor, () => {}, show, send);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(show).toHaveBeenCalledOnce();
  return { sheet: show.mock.calls[0]![0] as { consequences: string[]; confirmLabel: string; danger?: boolean }, send };
};

beforeEach(() => {
  vi.useFakeTimers();
  resetRegimentBattleOdds();
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: Date.now(), regiments: [] });
});
afterEach(() => {
  vi.useRealTimers();
  resetClientRegiments();
});

// Six-player playtest 2027-01-01 (pt-techtree): "6 attacks, 370 manpower", yes, then "Needs 10+ regiments" with room for 7.
describe("the hardest fight on an Expand To route", () => {
  it("is asked of the server, and named when the player can't raise what it takes", async () => {
    const { sheet, send } = await asked(2_000, () => answer(10, 0.6));
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: "ATTACK_PREVIEW", toX: 2, toY: 0 }));
    expect(sheet.consequences).toContain("The hardest fight needs 10 regiments. You can raise 3.");
    expect(sheet).toMatchObject({ confirmLabel: "Go anyway", danger: true });
  });

  it("comes with its odds when the player can", async () => {
    const { sheet } = await asked(2_000, () => answer(2, 0.85));
    expect(sheet.consequences).toContain("The hardest fight needs 2 regiments · 85% to win.");
    expect(sheet.confirmLabel).toBe("Expand and attack");
  });

  it("still asks when the server doesn't answer", async () => {
    const { sheet } = await asked(2_000);
    expect(sheet.consequences).toContain("The hardest fight needs 2 regiments.");
  });
});
