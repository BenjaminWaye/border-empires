import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FlagRegiment, RegimentState } from "@border-empires/shared";

// Owner 2026-12-28: "maybe regiments should recover on a flag as long as the flag is inside reach?", and flags on
// orders always keep one regiment back.
vi.hoisted(() => { process.env.MUSTER_SYSTEM_ENABLED = "true"; });
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => void vi.spyOn(Math, "random").mockReturnValue(0.5));
afterEach(() => vi.restoreAllMocks());

const { FLAG, HOME, leaveHouse, onFlag } = await import("./regiment-away.test-support.js");
const { SimulationRuntime } = await import("../runtime/runtime.js");

type World = ReturnType<typeof leaveHouse>;
const worn = (size: number, id = "worn"): FlagRegiment => ({ id, homeX: HOME.x, homeY: HOME.y, size });
const sizes = (w: World): number[] => (w.muster()?.regiments ?? []).map((r) => r.size);
const outsideReach = (w: World): void => void vi.spyOn(w.runtime, "isPlayerTileInReach").mockReturnValue(false);

describe("a worn regiment on a flag", () => {
  it("heals there inside reach, at half the rate at home and the same price", () => {
    const atHome: RegimentState = { id: "home", homeX: HOME.x, homeY: HOME.y, size: 20, status: "STATIONED" };
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: [worn(20)] }, regiments: [atHome] });
    // 80 strength: 48 seconds at home (100 a minute), 96 on the flag, in steps of 10.
    w.pass(52);
    expect(w.house().regiments![0]!.size).toBe(100);
    expect(sizes(w)[0]).toBeGreaterThan(50);
    expect(sizes(w)[0]).toBeLessThan(70);
    w.pass(50);
    expect(sizes(w)).toEqual([100]);
    expect(w.muster()?.amount).toBe(100);
    expect(w.house().manpower).toBeCloseTo(840, 1);
  });

  it("walks home outside reach instead", () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: [...onFlag(1), worn(20)] } });
    outsideReach(w);
    w.pass(3);
    expect(sizes(w)).toEqual([100]);
    expect(w.house().regiments).toEqual([expect.objectContaining({ id: "worn" })]);
  });

  it("stops healing when the flag loses reach", () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: [worn(80)] } });
    w.pass(14);
    const before = sizes(w)[0]!;
    expect(before).toBeGreaterThan(80);
    outsideReach(w);
    w.pass(60);
    expect(sizes(w)).toEqual([before]);
  });

  it("waits while the pool is dry", () => {
    const w = leaveHouse({ manpower: 0, flag: { mode: "HOLD", regiments: [worn(80)] } });
    w.pass(60);
    expect(sizes(w)).toEqual([80]);
    expect(w.house().manpower).toBeGreaterThanOrEqual(0);
  });

  it.each(["its flag attacks", "it defends in a battle"])("doesn't heal while %s", (fight) => {
    const flagKey = `${FLAG.x},${FLAG.y}`;
    const attacking = fight === "its flag attacks";
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: [worn(80)] } });
    // The flag paid for an attack launched from a tile further on; or a rival attacks the flag's own tile.
    const lock = attacking
      ? { commandId: "c", playerId: "p1", actionType: "ATTACK", manpowerCost: 0, originKey: "64,60", targetKey: "65,60", musterSourceKey: flagKey }
      : { commandId: "c", playerId: "p2", actionType: "ATTACK", manpowerCost: 0, originKey: "64,60", targetKey: flagKey, combatResolution: { regimentBattle: { regimentIds: ["worn"] } } };
    const locks = (w.runtime as unknown as { state: { locksByTile: { values: () => Iterable<unknown> } } }).state.locksByTile;
    const fighting = vi.spyOn(locks, "values").mockImplementation(() => [lock]);
    w.pass(30);
    expect(sizes(w)).toEqual([80]);
    fighting.mockRestore();
    w.pass(30);
    expect(sizes(w)[0]).toBeGreaterThan(80);
  });

  it("sits out the flag's attacks until it is whole", () => {
    const w = leaveHouse({ flag: { regiments: [...onFlag(2), worn(40)] } });
    w.pass(40);
    expect(w.attacks()).toBe(0);
    expect(w.muster()?.regiments?.find((r) => r.id === "worn")).toMatchObject({ resting: true });
    w.pass(80);
    expect(w.attacks()).toBeGreaterThan(0);
  });

  it("carries on healing after a restart", () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: [worn(40)] } });
    w.pass(20);
    const before = sizes(w)[0]!;
    let now = w.now();
    const restarted = new SimulationRuntime({ now: () => now, seedTiles: new Map(), initialState: w.runtime.exportSnapshotSections().initialState });
    const muster = () => JSON.parse(restarted.exportState().tiles.find((t) => t.x === FLAG.x && t.y === FLAG.y)!.musterJson!) as { regiments: FlagRegiment[] };
    expect(muster().regiments[0]).toMatchObject({ size: before, resting: true });
    for (let i = 0; i < 100; i += 1) restarted.tickSideTickers((now += 1_000));
    expect(muster().regiments[0]!.size).toBe(100);
    expect(muster().regiments[0]!.resting).toBeUndefined();
  });
});

describe("a flag on orders keeps one regiment back", () => {
  it("waits with exactly what the attack takes, and says one stays back", () => {
    // Plain garrisoned land takes two at Normal; the limit stops it from training a third.
    const w = leaveHouse({ flag: { regiments: onFlag(2), spendCap: 200 } });
    w.pass(120);
    expect(w.attacks()).toBe(0);
    expect(w.muster()?.regimentWait).toMatchObject({ regiments: 3, keptBack: 1 });
  });

  it("doesn't spend its last regiment on frontier land either", () => {
    // Two frontier attacks at 15 each would leave exactly nothing.
    const w = leaveHouse({ manpower: 0, flag: { regiments: [worn(30)] }, rival: () => ({ ownershipState: "FRONTIER" }) });
    vi.spyOn(w.runtime as unknown as { applyManpowerRegen: () => void }, "applyManpowerRegen").mockReturnValue(undefined);
    w.pass(300);
    expect(w.attacks()).toBeGreaterThan(0);
    expect(w.muster()?.regiments).toHaveLength(1);
  });

  it("never loses the flag, however badly its battles go", () => {
    vi.mocked(Math.random).mockReturnValue(0.999);
    const w = leaveHouse({ flag: { regiments: onFlag(3) } });
    for (let i = 0; i < 20; i += 1) {
      w.pass(30);
      expect(w.muster()?.regiments?.length ?? 0, `${i * 30} s`).toBeGreaterThan(0);
    }
    expect(w.attacks()).toBeGreaterThan(0);
  });
});
