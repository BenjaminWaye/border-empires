import { describe, expect, it, vi } from "vitest";
import { SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS, SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS } from "@border-empires/game-domain";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer } from "./runtime.test-helpers.js";

// Worldbreaker Shot (owner ask 2026-12-17): free, 24h cooldown, 3x3 crater,
// 5M population off every town in it (destroyed at zero), every building in it destroyed.
// Kept out of runtime.test.ts, which is far over the 500-line cap.

type TileFixture = Record<string, unknown>;

const engineTiles = (options: { omitTransformer?: boolean; engineCooldownUntil?: number }): TileFixture[] => [
  {
    x: 0, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED",
    economicStructure: { ownerId: "player-1", type: "SOVEREIGN_SIEGE_ENGINE", status: "active", ...(options.engineCooldownUntil ? { bombardCooldownUntil: options.engineCooldownUntil } : {}) }
  },
  ...(options.omitTransformer ? [] : [{ x: 1, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructure: { ownerId: "player-1", type: "AMBARIC_TRANSFORMER", status: "active" } }]),
  // §5.4 slot supply so neither structure is dormant.
  ...[3, 4, 6, 7, 8].map((x) => ({ x, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "GEMS" })),
  { x: 5, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "FISH" }
];

const enemyAegisDomeTiles = (domeX = 51): TileFixture[] => [
  { x: domeX, y: 50, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", economicStructure: { ownerId: "player-2", type: "AEGIS_DOME", status: "active" } },
  { x: domeX + 1, y: 50, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", economicStructure: { ownerId: "player-2", type: "AMBARIC_TRANSFORMER", status: "active" } },
  ...[2, 3, 5, 6, 7].map((dx) => ({ x: domeX + dx, y: 50, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", resource: "GEMS" })),
  { x: domeX + 4, y: 50, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", resource: "FARM" }
];

// The blast lands SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS after the shot is accepted; tests hold it here and land it on demand.
const pendingImpacts = new WeakMap<SimulationRuntime, Array<() => void>>();
const landPendingImpacts = (runtime: SimulationRuntime): void => {
  for (const task of (pendingImpacts.get(runtime) ?? []).splice(0)) task();
};

const buildRuntime = (targetArea: TileFixture[], options: { points?: number; omitTransformer?: boolean; engineCooldownUntil?: number; nowRef?: { value: number } } = {}): SimulationRuntime => {
  const pending: Array<() => void> = [];
  const runtime = new SimulationRuntime({
    now: () => options.nowRef?.value ?? 1_000,
    scheduleAfter: (delayMs, task) => {
      if (delayMs === SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS) pending.push(task);
    },
    initialPlayers: new Map([
      ["player-1", buildPlayer("player-1", { points: options.points ?? 20_000, manpower: 10_000, strategicResources: { CRYSTAL: 1_000 } })],
      ["player-2", buildPlayer("player-2", { isAi: true, manpower: 100 })]
    ]) as never,
    initialState: { tiles: [...engineTiles(options), ...targetArea] as never, activeLocks: [] }
  });
  pendingImpacts.set(runtime, pending);
  return runtime;
};

const enemyTile = (x: number, y: number, extra: TileFixture = {}): TileFixture => ({ x, y, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", ...extra });
const town = (population: number, populationTier: string, name = "Target"): TileFixture => ({ town: { type: "MARKET", name, populationTier, population } });

let clientSeq = 0;
const strike = async (runtime: SimulationRuntime, commandId = "strike", issuedAt = 1_000, options: { land?: boolean; toX?: number; toY?: number } = {}): Promise<Array<Record<string, unknown>>> => {
  const events: Array<Record<string, unknown>> = [];
  const off = runtime.onEvent((event) => events.push(event as unknown as Record<string, unknown>));
  runtime.submitCommand({
    commandId,
    sessionId: "session-1",
    playerId: "player-1",
    clientSeq: (clientSeq += 1),
    issuedAt,
    type: "SOVEREIGN_SIEGE_ENGINE_STRIKE",
    payloadJson: JSON.stringify({ fromX: 0, fromY: 0, toX: options.toX ?? 50, toY: options.toY ?? 50 })
  });
  await Promise.resolve();
  if (options.land !== false) landPendingImpacts(runtime);
  if (typeof off === "function") off();
  return events;
};

const tileAt = (runtime: SimulationRuntime, x: number, y: number) => runtime.exportState().tiles.find((tile) => tile.x === x && tile.y === y);
const townAt = (runtime: SimulationRuntime, x: number, y: number): { population?: number; populationTier?: string } | undefined => {
  const json = tileAt(runtime, x, y)?.townJson;
  return json ? (JSON.parse(json) as { population?: number; populationTier?: string }) : undefined;
};
const broadcastPayload = (events: Array<Record<string, unknown>>, messageType: string): Array<Record<string, unknown>> =>
  events
    .filter((e) => e.eventType === "PLAYER_MESSAGE" && e.playerId === "__broadcast__" && e.messageType === messageType)
    .map((e) => JSON.parse(e.payloadJson as string) as Record<string, unknown>);

describe("Worldbreaker Shot", () => {
  it("costs no coin: fires with an empty treasury and leaves coin untouched", async () => {
    const runtime = buildRuntime([enemyTile(50, 50)], { points: 0 });
    const events = await strike(runtime);
    expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_RESOLVED", commandId: "strike" }));
    expect(events.some((e) => e.eventType === "COMMAND_REJECTED")).toBe(false);
    expect(runtime.exportState().players.find((p) => p.id === "player-1")?.points).toBe(0);
  });

  it("can fire only once every 24 hours", async () => {
    const now = { value: 1_000 };
    const runtime = buildRuntime([enemyTile(50, 50)], { nowRef: now });
    await strike(runtime, "first");
    now.value = 1_000 + SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS - 1;
    const tooSoon = await strike(runtime, "second", now.value);
    expect(tooSoon).toContainEqual(expect.objectContaining({ eventType: "COMMAND_REJECTED", commandId: "second", message: "ability on cooldown" }));
    now.value = 1_000 + SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS;
    const ready = await strike(runtime, "third", now.value);
    expect(ready).toContainEqual(expect.objectContaining({ eventType: "COMMAND_RESOLVED", commandId: "third" }));
    expect(SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS).toBe(24 * 60 * 60_000);
  });

  it("destroys a town the 5M population loss empties, on the target and in the 3x3 around it", async () => {
    const runtime = buildRuntime([
      enemyTile(50, 50, town(1_000_000, "GREAT_CITY", "Center")),
      enemyTile(51, 51, town(4_999_999, "GREAT_CITY", "Corner")),
      enemyTile(52, 52, town(20_000, "TOWN", "Outside"))
    ]);
    await strike(runtime);
    expect(townAt(runtime, 50, 50)).toBeUndefined();
    expect(townAt(runtime, 51, 51)).toBeUndefined();
    // Two tiles out: outside the crater.
    expect(townAt(runtime, 52, 52)?.population).toBe(20_000);
    // The tile itself stays its owner's.
    expect(tileAt(runtime, 50, 50)?.ownerId).toBe("player-2");
  });

  it("takes a flat 5M off a town big enough to survive and re-tiers it", async () => {
    const runtime = buildRuntime([enemyTile(50, 50, town(7_000_000, "METROPOLIS"))]);
    await strike(runtime);
    expect(townAt(runtime, 50, 50)).toMatchObject({ population: 2_000_000, populationTier: "GREAT_CITY" });
  });

  it("destroys every building in the 3x3 but spares the caster's own land and anything outside it", async () => {
    const runtime = buildRuntime([
      enemyTile(50, 50, { economicStructure: { ownerId: "player-2", type: "INCUBATION_ENGINE", status: "active" } }),
      enemyTile(49, 50, { fort: { ownerId: "player-2", status: "active" } }),
      { x: 50, y: 49, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", fort: { ownerId: "player-1", status: "active" } },
      enemyTile(52, 50, { fort: { ownerId: "player-2", status: "active" } })
    ]);
    await strike(runtime);
    expect(tileAt(runtime, 50, 50)?.economicStructureJson).toBeUndefined();
    expect(tileAt(runtime, 49, 50)?.fortJson).toBeUndefined();
    expect(tileAt(runtime, 50, 49)?.fortJson).toBeDefined();
    expect(tileAt(runtime, 52, 50)?.fortJson).toBeDefined();
  });

  it("announces every shot to every player, with the engine it was fired from", async () => {
    const runtime = buildRuntime([enemyTile(50, 50, town(1_000_000, "GREAT_CITY", "Center"))]);
    const events = await strike(runtime, "strike-broadcast");
    expect(broadcastPayload(events, "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT")).toEqual([
      expect.objectContaining({
        strikeId: "strike-broadcast:bc",
        casterId: "player-1",
        casterName: "player-1",
        targetOwnerId: "player-2",
        sourceX: 0,
        sourceY: 0,
        targetX: 50,
        targetY: 50,
        townName: "Center",
        populationLost: 1_000_000,
        townDestroyed: true,
        townsDestroyed: 1
      })
    ]);
    // A shot on empty ground still shakes the world.
    const empty = buildRuntime([enemyTile(50, 50)]);
    const emptyEvents = await strike(empty, "strike-empty");
    expect(broadcastPayload(emptyEvents, "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT")).toEqual([
      expect.objectContaining({ strikeId: "strike-empty:bc", townName: "", populationLost: 0, townDestroyed: false })
    ]);
  });

  it("leaves a crater on the target and burnt ground on the struck tiles around it", async () => {
    const runtime = buildRuntime([enemyTile(50, 50), enemyTile(51, 50), { x: 49, y: 50, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" }]);
    const events = await strike(runtime, "strike-scorch");
    const marks = broadcastPayload(events, "SCORCH_MARKS").flatMap((message) => message.marks as Array<Record<string, unknown>>);
    expect(marks).toContainEqual({ x: 50, y: 50, occurredAt: 1_000, source: "crater" });
    expect(marks).toContainEqual({ x: 51, y: 50, occurredAt: 1_000, source: "siege_engine" });
    expect(marks.some((mark) => mark.x === 49 && mark.y === 50)).toBe(false);
  });

  it("charges first: nothing is hit until the shell lands, and a second shot can't be fired meanwhile", async () => {
    const runtime = buildRuntime([enemyTile(50, 50, { ...town(1_000_000, "GREAT_CITY"), fort: { ownerId: "player-2", status: "active" } })]);
    const events = await strike(runtime, "charging", 1_000, { land: false });
    expect(broadcastPayload(events, "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT")).toEqual([
      expect.objectContaining({ impactAt: 1_000 + SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS, townDestroyed: true })
    ]);
    expect(broadcastPayload(events, "SCORCH_MARKS")).toEqual([]);
    expect(townAt(runtime, 50, 50)?.population).toBe(1_000_000);
    expect(tileAt(runtime, 50, 50)?.fortJson).toBeDefined();
    const again = await strike(runtime, "again", 1_000, { land: false });
    expect(again).toContainEqual(expect.objectContaining({ eventType: "COMMAND_REJECTED", commandId: "again", message: "ability on cooldown" }));
    landPendingImpacts(runtime);
    expect(townAt(runtime, 50, 50)).toBeUndefined();
    expect(tileAt(runtime, 50, 50)?.fortJson).toBeUndefined();
  });

  it("is still blocked by an enemy Aegis Dome, changing nothing", async () => {
    const runtime = buildRuntime([enemyTile(50, 50, town(1_000, "TOWN")), ...enemyAegisDomeTiles()]);
    const events = await strike(runtime, "strike-aegis");
    expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_REJECTED", commandId: "strike-aegis", message: "blocked by an Aegis Dome" }));
    expect(townAt(runtime, 50, 50)?.population).toBe(1_000);
  });

  it("is rejected without a nearby Ambaric Transformer", async () => {
    const runtime = buildRuntime([enemyTile(50, 50)], { omitTransformer: true });
    const events = await strike(runtime);
    expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_REJECTED", message: "Sovereign Siege Engine requires a nearby Ambaric Transformer" }));
  });

  it("keeps the 24h cooldown on the engine itself, so it survives a restart", async () => {
    const runtime = buildRuntime([enemyTile(50, 50)]);
    await strike(runtime, "first");
    const engine = JSON.parse(tileAt(runtime, 0, 0)?.economicStructureJson ?? "{}") as { bombardCooldownUntil?: number };
    expect(engine.bombardCooldownUntil).toBe(1_000 + SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS);
    // A fresh runtime (no in-memory cooldown) loaded with that engine still refuses to fire.
    const restarted = buildRuntime([enemyTile(50, 50, town(1_000, "TOWN"))], { engineCooldownUntil: 1_000 + SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS });
    const events = await strike(restarted, "after-restart");
    expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_REJECTED", commandId: "after-restart", message: "ability on cooldown" }));
    expect(townAt(restarted, 50, 50)?.population).toBe(1_000);
  });

  it("spares crater tiles under an enemy Aegis Dome even when the centre is outside it", async () => {
    // Dome at x=76 covers x>=51 (radius 25) but not the target at x=50.
    const runtime = buildRuntime([enemyTile(50, 50, town(1_000, "TOWN", "Open")), enemyTile(51, 50, town(1_000, "TOWN", "Shielded")), ...enemyAegisDomeTiles(76)]);
    await strike(runtime, "strike-edge");
    expect(townAt(runtime, 50, 50)).toBeUndefined();
    expect(townAt(runtime, 51, 50)?.population).toBe(1_000);
  });

  it("rejects a target off the map", async () => {
    const runtime = buildRuntime([enemyTile(50, 50)]);
    const events = await strike(runtime, "off-map", 1_000, { toX: -1, toY: 50 });
    expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_REJECTED", commandId: "off-map", message: "target is off the map" }));
  });

  it("fizzles without spending the 24h if the engine is lost while it charges", async () => {
    const runtime = buildRuntime([enemyTile(50, 50, town(1_000, "TOWN"))]);
    await strike(runtime, "lost", 1_000, { land: false });
    // The engine is torn down before the shell lands.
    const tiles = (runtime as unknown as { state: { tiles: Map<string, Record<string, unknown>> } }).state.tiles;
    tiles.set("0,0", { ...tiles.get("0,0"), economicStructure: undefined });
    landPendingImpacts(runtime);
    expect(townAt(runtime, 50, 50)?.population).toBe(1_000);
  });

  it("runs the income guarantee for every House it hit, so one that lost its only town is not left without income", async () => {
    const runtime = buildRuntime([enemyTile(50, 50, town(1_000, "TOWN", "Only"))]);
    const guarantee = vi.spyOn(runtime as unknown as { ensureGrossIncomeSettlementForPlayer: (playerId: string, commandId: string) => boolean }, "ensureGrossIncomeSettlementForPlayer");
    await strike(runtime, "last-town");
    expect(townAt(runtime, 50, 50)).toBeUndefined();
    expect(guarantee).toHaveBeenCalledWith("player-2", "last-town");
    expect(guarantee).not.toHaveBeenCalledWith("player-1", expect.anything());
  });
});
