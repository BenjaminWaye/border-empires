import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Owner 2026-12-23: with regiments on, a human flag attacks garrisoned land with its effort ratio (1 to 4) of
// regiments for every defending unit, the tile's garrison counting as one (everywhere since 2026-12-27); while it saves up it says roughly how big the defence is, never the exact count.
vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});
// The regiments switch is read when the runtime is built; set it only while this file runs.
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());

const { SimulationRuntime } = await import("../runtime/runtime.js");
const { makePlayer } = await import("./muster-march-test-support.js");
const { aiBattleCounts } = await import("../ai-attack-odds/ai-attack-odds-runtime.js");
const { regimentsBackFromFight } = await import("./muster-regiment-sizing.js");
const { OWN_ORDER_HOLD_MS } = await import("../muster-own-order-hold/muster-own-order-hold.js");
const { COMBAT_LOCK_MS } = await import("@border-empires/shared");

const BASE = 60;
/** What an attack on a frontier tile spends (FRONTIER_ATTACK_MUSTER_COST). */
const FRONTIER_SPEND = 15;
type TileInit = { x: number; y: number; terrain: "LAND"; ownerId?: string; ownershipState?: "SETTLED" | "FRONTIER"; muster?: Record<string, unknown>; town?: Record<string, unknown> };
const owned = (x: number, y: number, muster?: Record<string, unknown>): TileInit => ({ x: x + BASE, y: y + BASE, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", ...(muster ? { muster } : {}) });
const rival = (x: number, y: number, town = false, frontier = false): TileInit => ({
  x: x + BASE, y: y + BASE, terrain: "LAND", ownerId: "player-2", ownershipState: frontier ? "FRONTIER" : "SETTLED", ...(town ? { town: { type: "MARKET", populationTier: "CITY" } } : {})
});
const worn = (id: string, size: number) => ({ id, homeX: 10 + BASE, homeY: 10 + BASE, size });
const flag = (amount: number, extra: Record<string, unknown> = {}) => ({ ownerId: "player-1", amount, mode: "ADVANCE", updatedAt: 1_000, ...extra });

// player-1 holds one flag tile; player-2's land lies east of it, with a city 3 tiles in when `townAt` is set.
// `frontier`: player-2's land next to the flag is frontier, not garrisoned.
const world = (amount: number, options: { town?: boolean; flagExtra?: Record<string, unknown>; isAi?: boolean; rivalRegiments?: number; frontier?: boolean; attackMod?: number; extraTiles?: TileInit[]; rivalFlag?: ReturnType<typeof worn>[]; now?: () => number } = {}) => {
  const frontier = options.frontier === true;
  const tiles: TileInit[] = [owned(10, 10, flag(amount, options.flagExtra)), rival(11, 10, false, frontier), rival(12, 10, false, frontier), rival(13, 10), rival(14, 10, options.town === true), ...(options.extraTiles ?? [])];
  if (options.rivalFlag) Object.assign(tiles[1]!, { muster: { ownerId: "player-2", amount: options.rivalFlag.length * 100, mode: "HOLD", updatedAt: 1_000, regiments: options.rivalFlag } });
  // An AI House stakes a share of its manpower cap on one battle, so it needs towns behind it.
  if (options.isAi) for (const x of [-20, -30]) tiles.push({ ...owned(x, -20), town: { type: "MARKET", populationTier: "METROPOLIS" } });
  const regiments = Array.from({ length: options.rivalRegiments ?? 0 }, (_, i) => ({
    id: `r-${i}`, unitId: "LEVY", size: 100, status: "STATIONED", homeX: 14 + BASE, homeY: 10 + BASE
  }));
  return new SimulationRuntime({
    now: options.now ?? (() => 1_000),
    initialPlayers: new Map([
      ["player-1", { ...makePlayer("player-1"), isAi: options.isAi ?? false, points: 10_000, mods: { attack: options.attackMod ?? 1, defense: 1, income: 1, vision: 20 } }],
      ["player-2", { ...makePlayer("player-2"), isAi: false, ...(regiments.length ? { regiments } : {}) }]
    ]) as never,
    initialState: { tiles, activeLocks: [] } as never
  });
};

const lockCosts = (runtime: InstanceType<typeof SimulationRuntime>): number[] =>
  runtime.exportState().activeLocks.filter((lock) => lock.playerId === "player-1").map((lock) => {
    // What the attack committed: a battle's attacker strength, else the manpower the single roll spends.
    const resolution = JSON.parse(lock.combatResolutionJson ?? "{}") as { regimentBattle?: { attackerStart: number }; result?: { manpowerDelta: number } };
    return resolution.regimentBattle?.attackerStart ?? -(resolution.result?.manpowerDelta ?? 0);
  });
const musterAt = (runtime: InstanceType<typeof SimulationRuntime>) => {
  const tile = runtime.exportState().tiles.find((entry) => entry.x === 10 + BASE && entry.y === 10 + BASE);
  return tile?.musterJson ? JSON.parse(tile.musterJson) : undefined;
};

describe("regiment-sized flag attacks", () => {
  // Six-player playtest 2026-12-29: effort did nothing against camps. Each regiment more lifts the single roll.
  it("sends its effort at an Insurgent camp, at better odds for more", () => {
    const camp = (commitManpower?: number) => {
      const regiments = [0, 1, 2, 3].map((i) => worn(`c${i}`, 100));
      const campTile = { ...rival(11, 10), ownerId: "barbarian-1", campId: `${11 + BASE},${10 + BASE}` };
      const runtime = new SimulationRuntime({
        now: () => 1_000,
        initialPlayers: new Map([["player-1", { ...makePlayer("player-1"), isAi: false }], ["barbarian-1", { ...makePlayer("barbarian-1"), isAi: false }]]) as never,
        initialState: { tiles: [owned(10, 10, flag(400, { regiments, ...(commitManpower ? { commitManpower } : {}) })), campTile], activeLocks: [] } as never
      });
      runtime.tickMuster(1_000);
      const lock = runtime.exportState().activeLocks[0];
      return (JSON.parse(lock?.combatResolutionJson ?? "{}") as { result?: { winChance: number } }).result?.winChance ?? 0;
    };
    const odds = [30, undefined, 90, 120].map((commit) => camp(commit)).map((chance) => chance / (1 - chance));
    // 1, 2, 3 and 4 regiments: twice the regiments, twice the odds ratio.
    expect(odds[0]).toBeGreaterThan(0);
    expect(odds.map((ratio) => ratio / odds[0]!)).toEqual([1, 2, 3, 4].map((n) => expect.closeTo(n, 5)));
  });

  // Owner 2026-12-27, "Battles everywhere": open land's garrison is one defending unit, like a town's.
  it("sends its effort at open land too: 2 regiments on Normal, 1 on Light", () => {
    const runtime = world(800);
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([200]);
    const light = world(800, { flagExtra: { commitManpower: 30 } });
    light.tickMuster(1_000);
    expect(lockCosts(light)).toEqual([100]);
  });

  it("sends 2 regiments per defending unit at guarded land on Normal effort, the militia counting as one", () => {
    const runtime = world(800, { town: true });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([200]);
  });

  it("scales with the effort ratio and the defender's waiting regiments", () => {
    // Double effort (120 over the 60 floor) is 4:1; militia + 1 regiment is 2 units.
    const runtime = world(800, { town: true, rivalRegiments: 1, flagExtra: { commitManpower: 120 } });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([800]);
  });

  // Review 2026-12-25: a regiment that lost 15 on a frontier tile could never cover "1 regiment" (sized as 100),
  // and damage never heals, so every flag that fought locked up.
  it("sends a worn regiment as one regiment, at the strength it has", () => {
    const runtime = world(85, { attackMod: 1.5, flagExtra: { commitManpower: 30, regiments: [worn("a", 85)] } });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([85]);
  });

  it("sends worn regiments as whole ones at guarded land", () => {
    // Normal 2:1 against the militia: 2 regiments, here 90 + 70.
    const runtime = world(160, { town: true, flagExtra: { regiments: [worn("a", 90), worn("b", 70)] } });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([160]);
  });

  it("waits and reports only the rough size of the defence when it holds too few", () => {
    const runtime = world(150, { town: true, rivalRegiments: 2 });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([]);
    // 3 units (militia + 2): "defended", a range of 3-4 units at 2:1, never the 3 itself.
    expect(musterAt(runtime)).toMatchObject({ insufficientManpower: true, regimentWait: { x: 11 + BASE, y: 10 + BASE, regiments: 6, upTo: 8, defence: "DEFENDED" } });
  });

  // Playtest 2026-12-27: the reason showed for one second, then the cooldown turned it into "Not enough manpower"
  // beside a pool of 1,700.
  it("keeps saying what it waits for through the cooldown", () => {
    const runtime = world(150, { town: true, rivalRegiments: 2 });
    runtime.tickMuster(1_000);
    runtime.tickMuster(2_000);
    expect(musterAt(runtime)).toMatchObject({ insufficientManpower: true, regimentWait: { x: 11 + BASE, y: 10 + BASE, regiments: 6, upTo: 8 } });
  });

  it("says what a march waits for too, on the way and at its target town", () => {
    const march = { mode: "MARCH", targetX: 14 + BASE, targetY: 10 + BASE };
    const onTheWay = world(150, { town: true, rivalRegiments: 2, flagExtra: march });
    onTheWay.tickMuster(1_000);
    onTheWay.tickMuster(2_000);
    expect(musterAt(onTheWay)).toMatchObject({ insufficientManpower: true, regimentWait: { x: 11 + BASE, y: 10 + BASE, regiments: 6, upTo: 8, defence: "DEFENDED" } });

    const runtime = new SimulationRuntime({
      now: () => 1_000,
      initialPlayers: new Map([["player-1", { ...makePlayer("player-1"), isAi: false }], ["player-2", { ...makePlayer("player-2"), isAi: false }]]) as never,
      initialState: { tiles: [owned(10, 10, flag(100, { mode: "MARCH", targetX: 11 + BASE, targetY: 10 + BASE })), rival(11, 10, true)], activeLocks: [] } as never
    });
    runtime.tickMuster(1_000);
    expect(musterAt(runtime)).toMatchObject({ insufficientManpower: true, regimentWait: { x: 11 + BASE, y: 10 + BASE, regiments: 2, defence: "LIGHT" } });
  });

  // Six-player playtest round 22 (pt-predator): the effort was measured against the target's own cost, which changes.
  it("keeps a march's effort whatever its target is, a frontier tile too", () => {
    const runtime = world(800, { extraTiles: [rival(15, 10, false, true)], flagExtra: { mode: "MARCH", targetX: 15 + BASE, targetY: 10 + BASE, commitManpower: 30 } });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([100]);
  });

  it("reads Extra on a march as 3:1", () => {
    const runtime = world(800, { town: true, flagExtra: { mode: "MARCH", targetX: 14 + BASE, targetY: 10 + BASE, commitManpower: 90 } });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([300]);
  });

  it("keeps a frontier tile's own cost, not a whole regiment (owner: \"keep it at 15 for the frontier\")", () => {
    const runtime = world(800, { town: true, frontier: true });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([FRONTIER_SPEND]);
    expect(musterAt(runtime)?.regimentWait).toBeUndefined();
  });

  // Owner 2026-12-27: a garrison is 50 soldiers, which the tile's own 60 manpower almost never beats.
  it("has an AI flag bring two regiments' worth where only the garrison defends", () => {
    for (const town of [true, false]) {
      const runtime = world(800, { town, isAi: true });
      runtime.tickMuster(1_000);
      expect(lockCosts(runtime)).toEqual([200]);
    }
  });

  // Playtest 2026-12-27: an AI House threw its 60 manpower at land one regiment guarded, at 0% odds, over and over.
  it("has an AI flag bring a 2:1 battle's manpower to land a regiment guards", () => {
    const runtime = world(800, { town: true, isAi: true, rivalRegiments: 1 });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([400]);
  });

  it("has an AI flag that holds too little save up instead of attacking", () => {
    const runtime = world(100, { town: true, isAi: true, rivalRegiments: 1 });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([]);
    // It says it waits for regiments, which its planner then sends.
    expect(musterAt(runtime)).toMatchObject({ insufficientManpower: true, regimentWait: { x: 11 + BASE, y: 10 + BASE } });
    const garrison = world(100, { isAi: true });
    garrison.tickMuster(1_000);
    expect(lockCosts(garrison)).toEqual([]);
    expect(musterAt(garrison)).toMatchObject({ insufficientManpower: true, regimentWait: { regiments: 2 } });
  });

  // Owner 2026-12-27: regiments on a flag defend its tile, frontier land included, so taking it costs a battle.
  it("sizes an attack on a frontier tile a flag of regiments holds as a battle, for a House and an AI alike", () => {
    const held = { frontier: true, rivalFlag: [worn("a", 100)] };
    // Militia + 1 regiment at 2:1.
    const human = world(400, { ...held, flagExtra: { regiments: ["1", "2", "3", "4"].map((id) => worn(id, 100)) } });
    human.tickMuster(1_000);
    expect(lockCosts(human)).toEqual([400]);
    const poor = world(100, { ...held, isAi: true });
    poor.tickMuster(1_000);
    expect(lockCosts(poor)).toEqual([]);
    const rich = world(800, { ...held, isAi: true });
    rich.tickMuster(1_000);
    expect(lockCosts(rich)).toEqual([400]);
  });

  // Owner 2026-12-27: "No, keep attacking". A wait below 50% odds was tried, and kept Light flags off garrisoned land.
  it("attacks on standing orders whatever its odds", () => {
    const four = { regiments: ["1", "2", "3", "4"].map((id) => worn(id, 100)) };
    const light = world(400, { town: true, rivalRegiments: 1, flagExtra: { ...four, commitManpower: 30, clearing: true } });
    light.tickMuster(1_000);
    expect(lockCosts(light)).toEqual([200]);
  });

  it("marches on at any odds", () => {
    const runtime = world(400, { town: true, rivalRegiments: 1, flagExtra: { mode: "MARCH", targetX: 14 + BASE, targetY: 10 + BASE, commitManpower: 30, regiments: [worn("a", 100), worn("b", 100)] } });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([200]);
  });

  it("counts guarded land too strong for the House, and leaves it alone", () => {
    const before = aiBattleCounts().tooStrong;
    const runtime = world(1_600, { town: true, isAi: true, rivalRegiments: 6 });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([]);
    expect(aiBattleCounts().tooStrong).toBeGreaterThan(before);
  });

  it("refuses an AI planner's attack on guarded land no flag can fund, and funds one it can", async () => {
    const before = aiBattleCounts().refused;
    const attackFrom = async (amount: number) => {
      const runtime = world(amount, { town: true, isAi: true, rivalRegiments: 1, flagExtra: { mode: "HOLD" } });
      const codes: string[] = [];
      runtime.onEvent((event) => { if (event.eventType === "COMMAND_REJECTED") codes.push(event.code); });
      runtime.submitCommand({
        commandId: "ai-attack", sessionId: "ai-runtime:player-1", playerId: "player-1", clientSeq: 1, issuedAt: 1_000, type: "ATTACK",
        payloadJson: JSON.stringify({ fromX: 10 + BASE, fromY: 10 + BASE, toX: 11 + BASE, toY: 10 + BASE })
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      return { codes, costs: lockCosts(runtime) };
    };
    expect(await attackFrom(100)).toEqual({ codes: ["INSUFFICIENT_REGIMENTS"], costs: [] });
    expect(aiBattleCounts().refused).toBe(before + 1);
    expect(await attackFrom(800)).toEqual({ codes: [], costs: [400] });
  });
});

// Owner 2026-12-23: "make manual attacks use regiments too".
describe("a player's own attack with regiments on", () => {
  const attack = (runtime: InstanceType<typeof SimulationRuntime>, payload: Record<string, unknown> = {}) => {
    const rejected: Array<{ code: string; message: string }> = [];
    runtime.onEvent((event) => {
      if (event.eventType === "COMMAND_REJECTED") rejected.push({ code: event.code, message: event.message });
    });
    runtime.submitCommand({
      commandId: "manual-attack", sessionId: "session-1", playerId: "player-1", clientSeq: 1, issuedAt: 1_000, type: "ATTACK",
      payloadJson: JSON.stringify({ fromX: 10 + BASE, fromY: 10 + BASE, toX: 11 + BASE, toY: 10 + BASE, ...payload })
    });
    return rejected;
  };

  it("commits 2 regiments per defender at guarded land on Normal effort, not the tile's 60", async () => {
    const runtime = world(800, { town: true, flagExtra: { mode: "HOLD" } });
    const rejected = attack(runtime, { commitManpower: 60 });
    await Promise.resolve();
    expect(rejected).toEqual([]);
    expect(lockCosts(runtime)).toEqual([200]);
  });

  it("leaves an attack on a frontier tile at its own cost", async () => {
    const runtime = world(800, { town: true, frontier: true, flagExtra: { mode: "HOLD" } });
    const rejected = attack(runtime);
    await Promise.resolve();
    expect(rejected).toEqual([]);
    expect(lockCosts(runtime)).toEqual([FRONTIER_SPEND]);
  });

  it("reads Double effort as 4:1", async () => {
    const runtime = world(800, { town: true, flagExtra: { mode: "HOLD" } });
    attack(runtime, { commitManpower: 120 });
    await Promise.resolve();
    expect(lockCosts(runtime)).toEqual([400]);
  });

  it("is refused with the rough need when the flag holds too few", async () => {
    // Two regiments, one worn: "2 here" counts regiments, not manpower (it used to say 1, from 150 / 100).
    const runtime = world(150, { town: true, rivalRegiments: 2, flagExtra: { mode: "HOLD", regiments: [worn("a", 100), worn("b", 50)] } });
    const rejected = attack(runtime);
    await Promise.resolve();
    expect(lockCosts(runtime)).toEqual([]);
    expect(rejected).toEqual([{ code: "INSUFFICIENT_REGIMENTS", message: `Needs 6–8 regiments for (${11 + BASE}, ${10 + BASE}), defended. 2 here — call more, or attack again at a lower effort.` }]);
  });

  // Review 2026-12-25: disbanding mid-attack walked the regiments home whole, and the attack's losses missed them.
  it("refuses to disband a flag of regiments while its attack is being fought", async () => {
    const runtime = world(100, { flagExtra: { mode: "HOLD", regiments: [worn("a", 100)] } });
    const rejected = attack(runtime, { commitManpower: 30 });
    await Promise.resolve();
    expect(lockCosts(runtime)).toEqual([100]);
    runtime.submitCommand({ commandId: "disband", sessionId: "session-1", playerId: "player-1", clientSeq: 2, issuedAt: 1_000, type: "CLEAR_MUSTER", payloadJson: JSON.stringify({ x: 10 + BASE, y: 10 + BASE }) });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(rejected).toContainEqual(expect.objectContaining({ code: "MUSTER_IN_FIGHT" }));
    expect(musterAt(runtime)?.regiments).toEqual([worn("a", 100)]);
  });

  // A won attack; a lost one also loses the tile it was launched from (resolveLostOrigin), flag and all.
  it("leaves the survivors on the flag after taking open land, losing only casualties", async () => {
    vi.useFakeTimers();
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0.5);
    let now = 1_000;
    try {
      const runtime = world(200, { flagExtra: { mode: "HOLD", regiments: [worn("a", 100), worn("b", 100)] }, now: () => now });
      attack(runtime);
      await Promise.resolve();
      expect(lockCosts(runtime)).toEqual([200]);
      now += COMBAT_LOCK_MS + 100;
      vi.advanceTimersByTime(COMBAT_LOCK_MS + 100);
      const { amount, regiments } = musterAt(runtime);
      // Even luck against 50 soldiers: some casualties, far from the 200 sent, and never the old flat 60.
      expect(amount).toBeGreaterThan(150);
      expect(amount).toBeLessThan(200);
      expect(regiments).toHaveLength(2);
    } finally {
      randomSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it("sends a worn regiment at its own strength", async () => {
    const runtime = world(85, { flagExtra: { mode: "HOLD", regiments: [worn("a", 85)] } });
    const rejected = attack(runtime, { commitManpower: 30 });
    await Promise.resolve();
    expect(rejected).toEqual([]);
    expect(lockCosts(runtime)).toEqual([85]);
  });

  // 2026-12-29: with 2 of its 3 regiments away in a fight, the flag noted "Needs 2–4 regiments" for its next tile and
  // kept saying it, "3 here — call more", for up to 10 seconds after the fight had given them back.
  // A marching army regroups on the tile it won instead (regiments/regiment-march-move.runtime.test.ts, owner 2026-12-31).
  it("sends an advancing flag's regiments on as soon as their fight ends", async () => {
    vi.useFakeTimers();
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0.5);
    let now = 1_000;
    const pass = (ms: number): void => {
      now += ms;
      vi.advanceTimersByTime(ms);
    };
    try {
      const flagExtra = { regiments: [worn("a", 100), worn("b", 100), worn("c", 100)] };
      const runtime = world(300, { attackMod: 3, extraTiles: [rival(9, 10)], flagExtra, now: () => now });
      runtime.tickMuster(now);
      await Promise.resolve();
      expect(lockCosts(runtime)).toHaveLength(1);
      // Just before the fight ends the flag looks for a second one: 1 free regiment is too few.
      const endsAt = runtime.exportState().activeLocks[0]!.resolvesAt;
      pass(endsAt - 1_000 - now);
      runtime.tickMuster(now);
      expect(musterAt(runtime)).toMatchObject({ inFlight: true, insufficientManpower: true, regimentWait: { regiments: 2 } });
      pass(1_100);
      expect(lockCosts(runtime)).toHaveLength(0);
      runtime.tickMuster(now);
      expect(lockCosts(runtime)).toHaveLength(1);
      expect(musterAt(runtime).regimentWait).toBeUndefined();
    } finally {
      randomSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  // Marches share their manpower out between the way and the target (march-budget.ts) and pay claims from what is
  // spare. A flag of regiments does neither: its effort is a ratio, and its strength is its regiments.
  it("sends a marching flag's full effort at the tile on the way, and keeps that effort for the target", () => {
    const orders = { mode: "MARCH", targetX: 14 + BASE, targetY: 10 + BASE, commitManpower: 90 };
    const runtime = world(300, { town: true, flagExtra: { ...orders, regiments: [worn("a", 100), worn("b", 100), worn("c", 100)] } });
    runtime.tickMuster(1_000);
    expect(lockCosts(runtime)).toEqual([300]);
    expect(musterAt(runtime)).toMatchObject({ commitManpower: 90, amount: 300 });
  });

  it("leaves regiments that come back for the player's own refused attack", () => {
    const flagTile = { muster: { insufficientManpower: true, inFlightCount: 1 } } as never;
    const input = { regimentsOnly: true, nowMs: 1_000, players: new Map([["player-1", { isAi: false }]]) } as never;
    expect(regimentsBackFromFight(input, flagTile, "player-1", 0, 1_000 + 10_000)).toBe(true);
    expect(regimentsBackFromFight(input, flagTile, "player-1", 0, 1_000 + OWN_ORDER_HOLD_MS)).toBe(false);
  });
});

