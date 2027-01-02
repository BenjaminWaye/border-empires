import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RegimentState } from "@border-empires/shared";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { applySimulationEventsToRecoveredState } from "../event-recovery/event-recovery.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import { shouldPersistEvent } from "../simulation-persistence-queue/simulation-persistence-queue.js";
import { leaveHouse, onFlag, HOME } from "./regiment-away.test-support.js";

// Regiments live on the player record; they must survive a snapshot -> cold boot round trip
// (runtime-snapshot-sections.ts -> runtime-hydration.ts) and show in exportState.
const regiments: RegimentState[] = [
  { id: "rg-a-0", homeX: 4, homeY: 5, size: 100, status: "TRAINING", readyAt: 9_000 },
  { id: "rg-a-1", homeX: 4, homeY: 5, size: 100, status: "MARCHING", targetX: 8, targetY: 5, departedAt: 1_000, arrivesAt: 241_000 }
];

const humanPlayer = (id: string) => ({
  id,
  isAi: false,
  points: 1_000,
  manpower: 1_000,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>(),
  regiments: structuredClone(regiments)
});

describe("regiments persistence", () => {
  it("keeps a House's regiments across a snapshot round trip", () => {
    const runtime = new SimulationRuntime({ now: () => 1_000, initialPlayers: new Map([["p1", humanPlayer("p1")]]), seedTiles: new Map(), initialState: { tiles: [], activeLocks: [] } });
    expect(runtime.exportState().players.find((player) => player.id === "p1")?.regiments).toEqual(regiments);

    const sections = runtime.exportSnapshotSections();
    const restarted = new SimulationRuntime({ now: () => 2_000, seedTiles: new Map(), initialState: sections.initialState });
    expect(restarted.exportState().players.find((player) => player.id === "p1")?.regiments).toEqual(regiments);
  });
});

// Six-player playtest 2027-01-01 (pt-warlord, pt-predator): the server stopped without saving, and every regiment trained
// or sent home since the last save was gone. What is logged must bring them back, with the House away.
describe("regiments after a server that stopped without saving", () => {
  beforeAll(() => {
    vi.stubEnv("REGIMENTS_ENABLED", "true");
    vi.stubEnv("MUSTER_SYSTEM_ENABLED", "true");
  });
  afterAll(() => vi.unstubAllEnvs());

  it("brings back the ones trained and the ones sent home, and the manpower they cost", async () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: onFlag(2) } });
    w.pass(2);
    const saved = structuredClone(w.runtime.exportSnapshotSections().initialState);
    const logged: SimulationEvent[] = [];
    w.runtime.onEvent((event) => { if (shouldPersistEvent(event)) logged.push(structuredClone(event)); });
    let clientSeq = 0;
    const order = async (type: string, payload: object): Promise<void> => {
      w.runtime.submitCommand({ commandId: type, sessionId: "s", playerId: "p1", clientSeq: (clientSeq += 1), issuedAt: w.now(), type: type as never, payloadJson: JSON.stringify(payload) });
      await Promise.resolve();
    };
    await order("TRAIN_REGIMENT", { x: HOME.x, y: HOME.y });
    await order("CLEAR_MUSTER", { x: 63, y: 60 });
    w.pass(2);
    const live = w.house();
    expect(live.regiments?.map((r) => r.id)).toEqual(expect.arrayContaining(["f0", "f1"]));
    expect(live.regiments).toHaveLength(3);
    const back = applySimulationEventsToRecoveredState(saved as never, logged).players.find((player) => player.id === "p1")!;
    expect(back.regiments?.map((r) => r.id).sort()).toEqual(live.regiments?.map((r) => r.id).sort());
    expect(back.manpower).toBeLessThan(950);
  });

  // Six-player playtest 2027-01-02 (pt-predator): six regiments stood one tile from a town when the server was
  // restarted, and "0 of 7, None yet" was all that was left of them.
  it("brings back an army that moved with its march", () => {
    const w = leaveHouse({ flag: { mode: "MARCH", targetX: 66, targetY: 60, commitManpower: 60, regiments: onFlag(3) }, rival: (x) => (x < 66 ? { ownershipState: "FRONTIER" } : undefined) });
    const saved = structuredClone(w.runtime.exportSnapshotSections().initialState);
    const logged: SimulationEvent[] = [];
    w.runtime.onEvent((event) => { if (shouldPersistEvent(event)) logged.push(structuredClone(event)); });
    for (let i = 0; i < 120 && w.flags()[0]?.x === 63; i += 1) w.pass(1);
    const [live] = w.flags();
    expect(live?.x).toBeGreaterThan(63);
    // The server stopped right after everyone else was told where the flag is, before its own next look around.
    const moved = logged.findLastIndex((event) => JSON.stringify(event).includes("glimpse"));
    expect(moved).toBeGreaterThanOrEqual(0);
    const back = applySimulationEventsToRecoveredState(saved as never, logged.slice(0, moved + 1)).tiles.filter((tile) => tile.muster?.ownerId === "p1");
    expect(back.map((tile) => [tile.x, tile.y])).toEqual([[live!.x, live!.y]]);
    expect(back[0]!.muster?.regiments?.map((r) => r.id)).toEqual(["f0", "f1", "f2"]);
    expect(back[0]!.muster).toMatchObject({ mode: "MARCH", targetX: 66, targetY: 60 });
  });
});
