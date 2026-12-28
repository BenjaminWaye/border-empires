import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Owner 2026-12-27: a regiment costs 1 Coin a day unless it stands in a fort; out of Coin, regiments stop attacking.
vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());

const { SimulationRuntime } = await import("../runtime/runtime.js");
const { makePlayer } = await import("../runtime-muster-tick/muster-march-test-support.js");
const { buildLivePlayerEconomySnapshot } = await import("../live-economy-snapshot.js");

const DAY = 1440;
/** More than the House's base income pays for. */
const BIG_ARMY = 30;
const HOME = { homeX: 70, homeY: 70 };
/** Two for an attack on open land, one the flag keeps back. */
const onFlag = ["f1", "f2", "f3"].map((id) => ({ id, ...HOME, size: 100 }));
const atHome = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `h${i}`, ...HOME, size: 100, status: "STATIONED" }));

const world = (options: { points: number; regiments?: unknown[]; flag?: boolean; fort?: boolean; mode?: string; enabled?: boolean }) => {
  vi.stubEnv("REGIMENTS_ENABLED", options.enabled === false ? "false" : "true");
  let now = 1_000;
  const land = (x: number, ownerId: string, extra: Record<string, unknown> = {}) => ({ x, y: 70, terrain: "LAND", ownerId, ownershipState: "SETTLED", ...extra });
  const tiles = [
    land(70, "player-1", options.fort ? { fort: { ownerId: "player-1", status: "active", variant: "FORT" } } : { afc: { ownerId: "player-1", status: "active" } }),
    land(75, "player-1", options.flag === false ? {} : { muster: { ownerId: "player-1", amount: 300, mode: options.mode ?? "ADVANCE", setAt: 1_000, updatedAt: 1_000, regiments: onFlag } }),
    land(76, "player-2")
  ];
  const runtime = new SimulationRuntime({
    now: () => now, isPlayerSubscribed: () => true,
    initialPlayers: new Map([
      ["player-1", { ...makePlayer("player-1"), isAi: false, points: options.points, ...(options.regiments ? { regiments: options.regiments } : {}) }],
      ["player-2", { ...makePlayer("player-2"), isAi: false }]
    ]) as never,
    initialState: { tiles, activeLocks: [] } as never
  });
  const messages: Record<string, unknown>[] = [];
  const rejected: string[] = [];
  runtime.onEvent((event) => {
    if (event.eventType === "PLAYER_MESSAGE" && event.playerId === "player-1") messages.push(JSON.parse(event.payloadJson) as Record<string, unknown>);
    if (event.eventType === "COMMAND_REJECTED") rejected.push(event.message);
  });
  const coin = () => runtime.exportState().players.find((player) => player.id === "player-1")!.points!;
  const attacks = () => runtime.exportState().activeLocks.filter((lock) => lock.playerId === "player-1").length;
  return { runtime, messages, rejected, coin, attacks, at: (ms: number) => (now = ms) };
};
const upkeepPerDay = (runtime: InstanceType<typeof SimulationRuntime>) => {
  const state = runtime.exportVisibleStateForPlayer("player-1");
  const economy = buildLivePlayerEconomySnapshot("player-1", state as never);
  return { gold: economy.upkeepPerMinute.gold * DAY, row: economy.economyBreakdown.GOLD.sinks.find((sink) => sink.label === "Regiments") };
};

describe("regiments cost Coin", () => {
  it("shows 1 Coin a day for each regiment, on a flag or at home, from the login screen on", () => {
    const { gold, row } = upkeepPerDay(world({ points: 50, regiments: atHome(3) }).runtime);
    expect(gold).toBeCloseTo(6);
    expect(row).toMatchObject({ count: 6 });
  });

  it("charges nothing for those standing in a fort, or with regiments off", () => {
    expect(upkeepPerDay(world({ points: 50, regiments: atHome(3), flag: false, fort: true }).runtime).gold).toBe(0);
    expect(upkeepPerDay(world({ points: 50, regiments: atHome(3), enabled: false }).runtime).gold).toBe(0);
  });

  it("takes the Coin from the treasury as time passes", () => {
    const spend = (regiments: number): number => {
      const t = world({ points: 50, regiments: atHome(regiments), mode: "HOLD" });
      t.runtime.tickMuster(1_000);
      t.runtime.tickMuster(t.at(1_000 + DAY * 60_000));
      return 50 - t.coin();
    };
    // Both are above the base income, which nets off while the player is away.
    expect(spend(BIG_ARMY) - spend(BIG_ARMY - 3)).toBeCloseTo(3, 1);
  });
});

describe("out of Coin", () => {
  it("a flag doesn't attack, and attacks again once there is Coin", () => {
    const broke = world({ points: 0, regiments: atHome(BIG_ARMY) });
    broke.runtime.tickMuster(1_000);
    expect(broke.attacks()).toBe(0);
    const paid = world({ points: 5, regiments: atHome(BIG_ARMY) });
    paid.runtime.tickMuster(1_000);
    expect(paid.attacks()).toBe(1);
  });

  it("keeps attacking on an empty treasury while income covers the regiments", () => {
    const t = world({ points: 0 });
    t.runtime.tickMuster(1_000);
    expect(t.attacks()).toBe(1);
  });

  it("refuses the player's own attack and says why", async () => {
    const t = world({ points: 0, mode: "HOLD", regiments: atHome(BIG_ARMY) });
    t.runtime.submitCommand({ commandId: "a", sessionId: "s", playerId: "player-1", clientSeq: 1, issuedAt: 1_000, type: "ATTACK", payloadJson: JSON.stringify({ fromX: 75, fromY: 70, toX: 76, toY: 70 }) });
    await Promise.resolve();
    expect(t.attacks()).toBe(0);
    expect(t.rejected).toEqual(["Out of Coin: regiments defend but won't attack."]);
  });

  it("tells the player once when it starts", () => {
    const t = world({ points: 0, mode: "HOLD", regiments: atHome(BIG_ARMY) });
    for (const ms of [1_000, 2_000, 3_000]) t.runtime.tickSideTickers(t.at(ms));
    expect(t.messages.filter((m) => m.type === "REGIMENTS").map((m) => m.unpaid)).toEqual([true]);
  });
});
