import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import { afcModuleFixtureTile, buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import { POOR_ODDS_MEMORY_MS } from "./poor-odds-memory.js";
import { AI_FLAG_POOR_ODDS_GRACE_MS } from "./ai-attack-odds-policy.js";
import { poorOddsFlagCounts } from "./ai-attack-odds-runtime.js";

type SeedTile = NonNullable<ConstructorParameters<typeof SimulationRuntime>[0]["initialState"]>["tiles"][number];
type Setup = { attackerIsAi?: boolean; rivalArmed?: boolean; rivalPlot?: "SETTLED" | "FRONTIER" };

/** ai-1 (or a human in its seat) holds (10,10)-(11,10) and faces player-2 at (12,10). */
const buildRuntime = (clock: { nowMs: number }, { attackerIsAi = true, rivalArmed = false, rivalPlot = "SETTLED" }: Setup) => {
  const plot = (x: number, y: number, ownerId: string, extra: Partial<SeedTile> = {}): SeedTile => ({ x, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", ...extra });
  const factory = (type: "TITANIUM_WEAPONS_FACTORY" | "UMBRITE_WEAPONS_FACTORY") => ({ economicStructure: { ownerId: "player-2", type, status: "active" as const } });
  return new SimulationRuntime({
    now: () => clock.nowMs,
    initialPlayers: new Map([
      ["ai-1", buildPlayer("ai-1", { isAi: attackerIsAi, manpower: 5_000, manpowerUpdatedAt: clock.nowMs })],
      ["player-2", buildPlayer("player-2", { manpower: 5_000, manpowerUpdatedAt: clock.nowMs })]
    ]),
    seedTiles: new Map(),
    initialState: {
      tiles: [
        afcModuleFixtureTile("ai-1"),
        plot(10, 10, "ai-1"),
        plot(11, 10, "ai-1"),
        plot(12, 10, "player-2", { ownershipState: rivalPlot }),
        ...(rivalArmed ? [plot(40, 40, "player-2", factory("TITANIUM_WEAPONS_FACTORY")), plot(41, 40, "player-2", factory("UMBRITE_WEAPONS_FACTORY"))] : [])
      ],
      activeLocks: []
    }
  });
};

const submit = async (runtime: SimulationRuntime, playerId: string, type: string, payload: Record<string, unknown>, seq: number) => {
  runtime.submitCommand({
    commandId: `${type}-${seq}`,
    sessionId: "session-1",
    playerId,
    clientSeq: seq,
    issuedAt: 1_000,
    type: type as "SET_MUSTER",
    payloadJson: JSON.stringify(payload)
  });
  await Promise.resolve();
};

const flagOn = (runtime: SimulationRuntime, x: number, y: number): string | undefined =>
  runtime.exportState().tiles.find((tile) => tile.x === x && tile.y === y)?.musterJson || undefined;

const run = async (setup: Setup, minutes: number) => {
  const clock = { nowMs: 1_000 };
  const runtime = buildRuntime(clock, setup);
  const events = collectEvents(runtime);
  await submit(runtime, "ai-1", "SET_MUSTER", { x: 11, y: 10, mode: "ADVANCE" }, 1);
  for (let minute = 0; minute < minutes; minute += 1) {
    clock.nowMs += 60_000;
    runtime.tickMuster(clock.nowMs);
    await Promise.resolve();
  }
  return { runtime, clock, attacked: events.some((event) => event.eventType === "COMMAND_ACCEPTED" && event.actionType === "ATTACK") };
};
const GRACE_MINUTES = AI_FLAG_POOR_ODDS_GRACE_MS / 60_000;

describe("AI muster flags weigh the odds", () => {
  it("attacks an evenly matched garrison", async () => {
    expect((await run({}, GRACE_MINUTES - 1)).attacked).toBe(true);
  });

  it("holds fire against a garrison backed by weapons factories it lacks, then strikes the flag", async () => {
    const before = poorOddsFlagCounts();
    const early = await run({ rivalArmed: true }, GRACE_MINUTES - 2);
    expect(early.attacked).toBe(false);
    expect(flagOn(early.runtime, 11, 10)).toBeDefined();

    const late = await run({ rivalArmed: true }, GRACE_MINUTES + 2);
    expect(late.attacked).toBe(false);
    expect(flagOn(late.runtime, 11, 10)).toBeUndefined();
    const after = poorOddsFlagCounts();
    expect(after.targetsSkipped).toBeGreaterThan(before.targetsSkipped);
    expect(after.flagsDisbanded).toBe(before.flagsDisbanded + 1);
  });

  it("still takes an armed rival's undefended frontier plot", async () => {
    expect((await run({ rivalArmed: true, rivalPlot: "FRONTIER" }, GRACE_MINUTES - 1)).attacked).toBe(true);
  });

  it("leaves a human's flag to attack whatever its owner pointed it at", async () => {
    expect((await run({ rivalArmed: true, attackerIsAi: false }, GRACE_MINUTES - 1)).attacked).toBe(true);
  });
});

describe("planner export", () => {
  it("names the tiles a struck flag turned down, until the memory runs out", async () => {
    const { runtime, clock } = await run({ rivalArmed: true }, GRACE_MINUTES + 2);
    const turnedDown = () => runtime.exportPlannerPlayerViews(["ai-1"])[0]!.poorOddsTargetKeys;
    expect(turnedDown()).toEqual(["12,10"]);
    clock.nowMs += POOR_ODDS_MEMORY_MS;
    expect(turnedDown()).toEqual([]);
  });

  it("names nothing while the flag still stands", async () => {
    const { runtime } = await run({ rivalArmed: true }, GRACE_MINUTES - 2);
    expect(runtime.exportPlannerPlayerViews(["ai-1"])[0]!.poorOddsTargetKeys).toEqual([]);
  });

  it("tells the planner how an attack on each hostile neighbour is weighted", () => {
    const runtime = buildRuntime({ nowMs: 1_000 }, { rivalArmed: true });
    const view = runtime.exportPlannerPlayerViews(["ai-1"])[0]!;
    expect(view.hostileNeighbours?.find((entry) => entry.playerId === "player-2")?.attackModifiers?.noWarIndustryDefenseVulnerabilityMult).toBe(2);
    // Crosses to the planner's worker thread.
    expect(() => structuredClone(view.hostileNeighbours)).not.toThrow();
  });
});
