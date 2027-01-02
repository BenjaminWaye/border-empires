import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Owner 2026-12-27: every fort can fall. An empty one falls to the regiments it takes to attack it; a held one wears
// down. Fought through the whole runtime, from the player's order to the tile changing hands.
vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());

const { SimulationRuntime } = await import("../runtime/runtime.js");
const { makePlayer } = await import("../runtime-muster-tick/muster-march-test-support.js");
const { COMBAT_LOCK_MS } = await import("@border-empires/shared");

type FortVariant = "FORT" | "TITANIUM_BASTION" | "THUNDER_BASTION";

/** player-1's flag of `sent` regiments attacks the fort next door, near player-2's city; `inside` regiments wait in the fort. */
const assault = async (variant: FortVariant, sent: number, inside = 0) => {
  vi.useFakeTimers();
  const dice = vi.spyOn(Math, "random").mockReturnValue(0.5);
  let now = 1_000;
  try {
    const flagRegiments = Array.from({ length: sent }, (_, i) => ({ id: `a-${i}`, homeX: 70, homeY: 70, size: 100 }));
    const runtime = new SimulationRuntime({
      now: () => now,
      initialPlayers: new Map([
        ["player-1", { ...makePlayer("player-1"), isAi: false }],
        ["player-2", { ...makePlayer("player-2"), isAi: false, regiments: Array.from({ length: inside }, (_, i) => ({ id: `d-${i}`, unitId: "LEVY", size: 100, status: "STATIONED", homeX: 71, homeY: 70 })) }]
      ]) as never,
      initialState: {
        tiles: [
          { x: 70, y: 70, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", muster: { ownerId: "player-1", amount: sent * 100, mode: "HOLD", updatedAt: 1_000, regiments: flagRegiments } },
          // The attacker's own town keeps the flag's tile in supply.
          { x: 69, y: 70, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "CITY" } },
          { x: 71, y: 70, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", fort: { ownerId: "player-2", status: "active", variant } },
          { x: 73, y: 70, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "CITY" } },
          // A Thunder Bastion runs on 4 titanium; without it the fort is dormant and has no wall.
          ...[73, 74, 75, 76].map((x) => ({ x, y: 72, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", resource: "TITANIUM" }))
        ],
        activeLocks: []
      } as never
    });
    const rejected: string[] = [];
    runtime.onEvent((event) => {
      if (event.eventType === "COMMAND_REJECTED") rejected.push(event.code);
    });
    runtime.submitCommand({
      commandId: "assault", sessionId: "session-1", playerId: "player-1", clientSeq: 1, issuedAt: 1_000, type: "ATTACK",
      payloadJson: JSON.stringify({ fromX: 70, fromY: 70, toX: 71, toY: 70 })
    });
    await Promise.resolve();
    const resolution = JSON.parse(runtime.exportState().activeLocks[0]?.combatResolutionJson ?? "{}") as { regimentBattle?: { why?: { factors: { label: string }[] } } };
    const factors = resolution.regimentBattle?.why?.factors.map((factor) => factor.label) ?? [];
    now += COMBAT_LOCK_MS + 100;
    vi.advanceTimersByTime(COMBAT_LOCK_MS + 100);
    const state = runtime.exportState();
    const owner = (x: number) => state.tiles.find((tile) => tile.x === x && tile.y === 70)?.ownerId;
    const defenders = state.players.find((player) => player.id === "player-2")?.regiments ?? [];
    return { rejected, factors, fortOwner: owner(71), launchOwner: owner(70), defenderStrength: defenders.reduce((sum, regiment) => sum + regiment.size, 0) };
  } finally {
    dice.mockRestore();
    vi.useRealTimers();
  }
};

describe("assaulting a fort with regiments", () => {
  it.each([["FORT", 10], ["TITANIUM_BASTION", 10], ["THUNDER_BASTION", 10]] as const)("takes an empty %s", async (variant, sent) => {
    expect(await assault(variant, sent)).toMatchObject({ rejected: [], factors: expect.arrayContaining([`Fort (${variant})`]), fortOwner: "player-1" });
  });

  it("refuses an attack on a Thunder Bastion with fewer regiments than it takes", async () => {
    expect(await assault("THUNDER_BASTION", 9)).toMatchObject({ rejected: ["INSUFFICIENT_REGIMENTS"], fortOwner: "player-2" });
  });

  it("wears down a full Thunder Bastion, and the attacker's survivors keep their tile", async () => {
    const held = await assault("THUNDER_BASTION", 22, 9);
    expect(held).toMatchObject({ rejected: [], fortOwner: "player-2", launchOwner: "player-1" });
    expect(held.defenderStrength).toBeLessThan(900);
  });
});
