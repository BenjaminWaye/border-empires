import { describe, expect, it } from "vitest";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";
import { ExploredTilesStore } from "../explored-tiles/explored-tiles-store.js";
import { applyRecoveredAfcState } from "../event-recovery/event-recovery-afc-state.js";
import { afcPlayerStatePayload } from "../afc-specializations/afc-player-state.js";

const flush = async (): Promise<void> => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

/** Home AFC at (10,10) on p's land (8..12); open land east to x=40; p has explored x <= 30; e holds (33,20). */
const fixture = (options: { domains?: string[]; edit?: (tiles: DomainTileState[]) => void; activeLocks?: Array<Record<string, unknown>> } = {}) => {
  const tiles: DomainTileState[] = [];
  for (let x = 5; x <= 40; x++) for (let y = 5; y <= 30; y++) {
    const home = x >= 8 && x <= 12 && y >= 8 && y <= 12;
    tiles.push({ x, y, terrain: "LAND", ...(home ? { ownerId: "p", ownershipState: "SETTLED" as const } : {}) });
  }
  tiles.find(t => t.x === 10 && t.y === 10)!.afc = { ownerId: "p", status: "active", activatedAt: 0 };
  tiles.find(t => t.x === 22 && t.y === 22)!.terrain = "SEA";
  tiles.find(t => t.x === 26 && t.y === 15)!.resource = "FARM";
  const rival = tiles.find(t => t.x === 28 && t.y === 26)!;
  rival.ownerId = "e"; rival.ownershipState = "FRONTIER";
  options.edit?.(tiles);
  const explored = new ExploredTilesStore(WORLD_WIDTH, WORLD_HEIGHT);
  for (let x = 5; x <= 30; x++) for (let y = 5; y <= 30; y++) explored.mark("p", x, y);
  const player = buildPlayer("p", { points: 500, manpower: 1000, landingReserveGranted: true });
  player.afcUpgradeRuleset = "afc-v1";
  for (const id of options.domains ?? ["afc-dominion-3"]) player.domainIds.add(id);
  const runtime = new SimulationRuntime({ now: () => 5000, scheduleAfter: (delay, callback) => { if (delay === 0) callback(); },
    initialPlayers: new Map([["p", player], ["e", buildPlayer("e", { points: 500 })]]),
    seedTiles: new Map(), initialState: { tiles, activeLocks: (options.activeLocks ?? []) as never[], exploredTiles: explored.exportSnapshot() } });
  const events = collectEvents(runtime);
  let sequence = 0;
  const callDown = async (x: number, y: number): Promise<string> => {
    const commandId = `call-down-${++sequence}`;
    const command: CommandEnvelope = { type: "CALL_DOWN_AFC", commandId, playerId: "p", sessionId: "t", clientSeq: sequence, issuedAt: 5000, payloadJson: JSON.stringify({ x, y }) };
    runtime.submitCommand(command);
    await flush();
    return commandId;
  };
  const tileAt = (x: number, y: number) => runtime.exportState().tiles.find(t => t.x === x && t.y === y);
  const rejection = (commandId: string) => events.find(e => e.eventType === "COMMAND_REJECTED" && e.commandId === commandId);
  const exported = () => runtime.exportState().players.find(p => p.id === "p")!;
  return { runtime, events, callDown, tileAt, rejection, exported };
};

describe("Orbital Drop Clearance (CALL_DOWN_AFC)", () => {
  it("lands one free AFC on explored neutral land, claims its footprint, and spends the only charge", async () => {
    const f = fixture();
    const manpowerBefore = f.exported().manpower;
    const id = await f.callDown(20, 15);
    expect(f.rejection(id)).toBeUndefined();
    expect(f.events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_RESOLVED", commandId: id }));
    expect(f.tileAt(20, 15)).toMatchObject({ ownerId: "p", ownershipState: "SETTLED" });
    expect(f.tileAt(20, 15)?.afcJson).toContain('"status":"active"');
    expect(f.tileAt(21, 16)?.ownerId).toBe("p");
    expect(f.exported().points).toBe(500);
    expect(f.exported().manpower).toBe(manpowerBefore);
    expect(f.exported().afcCampaign?.callDownsUsed).toBe(1);
    const second = await f.callDown(20, 25);
    expect(f.rejection(second)).toMatchObject({ message: "Your free AFC has already been called down" });
  });

  it("refuses unexplored, water, obstructed and rival sites without spending the charge", async () => {
    const f = fixture();
    expect(f.rejection(await f.callDown(35, 15))).toMatchObject({ code: "BUILD_INVALID", message: "Explore this land first" });
    expect(f.rejection(await f.callDown(22, 22))).toMatchObject({ message: "Needs open land" });
    expect(f.rejection(await f.callDown(26, 16))).toMatchObject({ message: "Needs a clear 3×3 footprint" });
    expect(f.rejection(await f.callDown(28, 26))).toMatchObject({ message: "Another House holds this land" });
    expect(f.rejection(await f.callDown(27, 25))).toMatchObject({ message: "Another House holds this land" });
    expect(f.rejection(await f.callDown(11, 11))).toMatchObject({ message: "Needs a clear 3×3 footprint" });
    expect(f.exported().afcCampaign?.callDownsUsed ?? 0).toBe(0);
    expect(f.rejection(await f.callDown(20, 15))).toBeUndefined();
  });

  it("is refused to a House without the upgrade", async () => {
    const f = fixture({ domains: ["afc-dominion-1"] });
    expect(f.rejection(await f.callDown(20, 15))).toMatchObject({ message: "requires Orbital Drop Clearance" });
    expect(f.tileAt(20, 15)?.ownerId).toBeUndefined();
  });

  it("persists the spent charge through event recovery", () => {
    const recovered = { afcCampaign: undefined } as Parameters<typeof applyRecoveredAfcState>[0];
    applyRecoveredAfcState(recovered, afcPlayerStatePayload({ ...buildPlayer("p"), afcUpgradeRuleset: "afc-v1", afcCampaign: { callDownsUsed: 1 } }));
    expect(recovered.afcCampaign?.callDownsUsed).toBe(1);
  });

  it("lands like a commissioned AFC: no guaranteed footprint, camps and waystations in reach left alone", async () => {
    const at = (tiles: DomainTileState[], x: number, y: number) => tiles.find(t => t.x === x && t.y === y)!;
    const f = fixture({ edit: (tiles) => {
      Object.assign(at(tiles, 20, 18), { ownerId: "barbarian-1", ownershipState: "BARBARIAN" });
      Object.assign(at(tiles, 23, 15), { waystation: { activated: false } });
    } });
    expect(f.rejection(await f.callDown(20, 15))).toBeUndefined();
    expect(f.tileAt(20, 15)?.afcJson).not.toContain("landedAt");
    expect(f.tileAt(20, 18)?.ownerId).toBe("barbarian-1");
    expect(f.tileAt(23, 15)?.waystationJson).toBeDefined();
  });

  it("refuses while any footprint tile is under a lock, without spending the charge", async () => {
    const lock = { commandId: "lock-1", playerId: "e", actionType: "ATTACK", originX: 22, originY: 17, targetX: 21, targetY: 16,
      originKey: "22,17", targetKey: "21,16", resolvesAt: 99_999, manpowerCost: 10 };
    const f = fixture({ activeLocks: [lock] });
    expect(f.rejection(await f.callDown(20, 15))).toMatchObject({ message: "This land is being fought over or settled" });
    expect(f.exported().afcCampaign?.callDownsUsed ?? 0).toBe(0);
  });
});
