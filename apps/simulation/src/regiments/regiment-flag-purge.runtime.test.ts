import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RegimentState } from "@border-empires/shared";

// Owner 2026-12-28: "remember that a flag can be blown up with aether purge". A purge in the middle of healing must
// leave no regiment stuck, none on the flag alive, and take no manpower for them afterwards.
vi.hoisted(() => { process.env.MUSTER_SYSTEM_ENABLED = "true"; });
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => void vi.spyOn(Math, "random").mockReturnValue(0.5));
afterEach(() => vi.restoreAllMocks());

const { FLAG, HOME, leaveHouse, onFlag } = await import("./regiment-away.test-support.js");

type Cover = { newcomerProtection?: { ownerId: string; until: number } };
const { readAwayLedger } = await import("../welcome-back/welcome-back-ledger.js");

type World = ReturnType<typeof leaveHouse>;
const raised = { homeX: HOME.x, homeY: HOME.y };
/** The rival's Aether Tower, and the crystal that powers it. */
const tower = (x: number, y: number) =>
  x === 66 && y === 60 ? { observatory: { ownerId: "p2", status: "active" as const } } : x === 70 && y === 62 ? { resource: "GEMS" as const } : undefined;

const purge = async (w: World, target: { x: number; y: number }): Promise<void> => {
  const state = (w.runtime as unknown as { state: { players: Map<string, { techIds: Set<string> }> } }).state;
  state.players.get("p2")!.techIds.add("crystal-lattices");
  w.runtime.submitCommand({ commandId: "purge", sessionId: "s", playerId: "p2", clientSeq: 1, issuedAt: w.now(), type: "AETHER_LANCE", payloadJson: JSON.stringify(target) });
  await Promise.resolve();
};

describe("Aether Purge on a flag of regiments", () => {
  it("destroys the flag with the regiments healing on it; the ones coming to it wait at home", async () => {
    const coming: RegimentState[] = [
      { id: "marching", ...raised, size: 100, status: "MARCHING", targetX: FLAG.x, targetY: FLAG.y, departedAt: 1_000, arrivesAt: 60_000 },
      { id: "training", ...raised, size: 100, status: "TRAINING", readyAt: 50_000, forFlagX: FLAG.x, forFlagY: FLAG.y }
    ];
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: [...onFlag(1), { id: "worn", ...raised, size: 40 }] }, regiments: coming, rival: tower });
    w.pass(20);
    const pool = w.house().manpower!;
    expect(pool).toBeLessThan(1_000);
    await purge(w, FLAG);
    expect(w.tileAt(FLAG.x, FLAG.y)?.ownerId).toBeUndefined();
    expect(w.muster()).toBeUndefined();
    w.pass(300);
    expect(w.house().manpower).toBe(pool);
    expect(w.house().regiments).toEqual([{ id: "marching", ...raised, size: 100, status: "STATIONED" }, { id: "training", ...raised, size: 100, status: "STATIONED" }]);
  });

  // Six-player playtest 2027-01-05 (pt-predator): four regiments purged overnight were in no list of losses.
  it("tells its owner what stood there", async () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: onFlag(2) }, rival: tower });
    const told: Array<Record<string, unknown>> = [];
    w.runtime.onEvent((event) => { if (event.eventType === "PLAYER_MESSAGE" && event.messageType === "MUSTER_LOST") told.push({ to: event.playerId, ...(JSON.parse(event.payloadJson) as object) }); });
    await purge(w, FLAG);
    expect(told).toEqual([expect.objectContaining({ to: w.house().id, regiments: 2, purged: true, byPlayerId: "p2" })]);
    const { players } = (w.runtime as unknown as { state: { players: Map<string, Parameters<typeof readAwayLedger>[0]> } }).state;
    expect(readAwayLedger(players.get("p1")!)?.regimentsLost).toBe(2);
  });

  // Six-player playtest 2027-01-06 (pt-grandparent): a purge turned a newcomer's base neutral on the first night.
  it("is refused on a newcomer's protected town, and spends no shot", async () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: onFlag(1) }, rival: tower });
    const live = w.runtime as unknown as { state: { tiles: Map<string, { town?: Cover }> } };
    const home = live.state.tiles.get(`${HOME.x},${HOME.y}`)!;
    live.state.tiles.set(`${HOME.x},${HOME.y}`, { ...home, town: { ...home.town, newcomerProtection: { ownerId: w.house().id, until: w.now() + 60_000 } } });
    const refused: string[] = [];
    w.runtime.onEvent((event) => { if (event.eventType === "COMMAND_REJECTED") refused.push(event.code); });
    await purge(w, HOME);
    expect(refused).toEqual(["SHIELDED"]);
    expect(w.tileAt(HOME.x, HOME.y)?.ownerId).toBe(w.house().id);
  });

  it("leaves one refilling at home for that flag to finish there, free to be called again", async () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: [...onFlag(1), { id: "worn", ...raised, size: 40 }] }, rival: tower });
    vi.spyOn(w.runtime, "isPlayerTileInReach").mockReturnValue(false);
    w.pass(15);
    await purge(w, FLAG);
    w.pass(120);
    expect(w.house().regiments).toEqual([{ id: "worn", ...raised, size: 100, status: "STATIONED" }]);
    expect(w.house().manpower).toBeCloseTo(940, 5);
  });

  it("in the middle of the flag's own attack, brings no regiment or manpower back", async () => {
    const w = leaveHouse({ flag: { regiments: onFlag(3) }, rival: tower });
    for (let i = 0; i < 60 && w.runtime.exportState().activeLocks.length === 0; i += 1) w.pass(1);
    expect(w.runtime.exportState().activeLocks).toHaveLength(1);
    await purge(w, FLAG);
    w.pass(60);
    expect(w.runtime.exportState().activeLocks).toHaveLength(0);
    expect(w.muster()).toBeUndefined();
    expect(w.house().regiments).toBeUndefined();
    expect(w.house().manpower).toBe(1_000);
  });

  it("on the town that gives the flag its reach, stops the healing and leaves the flag", async () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: [...onFlag(1), { id: "worn", ...raised, size: 40 }] }, rival: tower });
    w.pass(20);
    const size = w.muster()?.regiments?.[1]?.size;
    expect(size).toBeGreaterThan(40);
    await purge(w, HOME);
    expect(w.runtime.isPlayerTileInReach("p1", FLAG.x, FLAG.y)).toBe(false);
    w.pass(120);
    expect(w.muster()?.regiments?.map((r) => r.size)).toEqual([100, size]);
  });
});
