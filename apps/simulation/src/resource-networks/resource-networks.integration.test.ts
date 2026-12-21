import { afcModuleFixtureTile } from "../runtime/runtime.test-helpers.js";
import { createPlayersFromRecoveredState } from "../runtime-hydration.js";
import { buildLivePlayerEconomySnapshot } from "../live-economy-snapshot.js";
import { describe, expect, it, vi } from "vitest";
import { MANPOWER_REFILL_WINDOW_MS, NETWORK_RESOURCES, RESOURCE_NETWORKS, lastManpowerRefillAtMs, structureBuildDurationMs } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";

const boundary = lastManpowerRefillAtMs("p", 100 * MANPOWER_REFILL_WINDOW_MS);
const techIds = new Set(NETWORK_RESOURCES.map(resource => RESOURCE_NETWORKS[resource].tech));
const land = (x: number,y: number): DomainTileState => ({ x,y,terrain:"LAND",ownerId:"p",ownershipState:"SETTLED" });
function fixture(developed: boolean, now: () => number, manpower = 0, techs: Set<string> = techIds, extraConsumers = false, consumers?: { factories: number; depots: number }, townTier: "TOWN" | "CITY" | "METROPOLIS" = "TOWN"): SimulationRuntime {
  const tiles: DomainTileState[] = [];
  for (let y = 9; y <= 11; y += 1) for (let x = 9; x <= 11; x += 1) tiles.push(land(x,y));
  tiles.find(tile => tile.x === 10 && tile.y === 10)!.town = { name:"Heartland",type:"MARKET",populationTier:townTier,population:50000,maxPopulation:100000 };
  for (const [x,y,type] of [[9,9,"ANCILLARY_FACTORY"],[9,10,"MANUFACTORY"],[9,11,"TRADE_NEXUS"]] as const) {
    tiles.find(tile => tile.x === x && tile.y === y)!.economicStructure = { ownerId:"p", type, status:"active" };
  }
  tiles.find(tile => tile.x === 11 && tile.y === 10)!.economicStructure = { ownerId: "p", type: "ANCILLARY_DEPOT", status: "active" };
  if (extraConsumers) {
    tiles.find(tile => tile.x === 10 && tile.y === 9)!.economicStructure = { ownerId:"p",type:"ANCILLARY_FACTORY",status:"active" };
    tiles.find(tile => tile.x === 10 && tile.y === 11)!.economicStructure = { ownerId:"p",type:"ANCILLARY_FACTORY",status:"active" };
    for (let y = 99; y <= 101; y += 1) for (let x = 99; x <= 101; x += 1) tiles.push(land(x,y));
    tiles.find(tile => tile.x === 100 && tile.y === 100)!.town = { name:"Expansion",type:"MARKET",populationTier:"TOWN",population:50000,maxPopulation:100000 };
    tiles.find(tile => tile.x === 99 && tile.y === 100)!.economicStructure = { ownerId:"p",type:"MANUFACTORY",status:"active" };
    tiles.find(tile => tile.x === 99 && tile.y === 101)!.economicStructure = { ownerId:"p",type:"TRADE_NEXUS",status:"active" };
  }
  for (let i = 0; i < 24; i += 1) tiles.push({ ...land(40+i,40), resource:"FARM" });
  NETWORK_RESOURCES.forEach((resource,i) => tiles.push({ ...land(20+i,20), resource,
    ...(developed ? { economicStructure: { ownerId:"p",type:RESOURCE_NETWORKS[resource].building,status:"active" as const } } : {}) }));
  if (consumers) {
    for (const tile of tiles) if (tile.economicStructure?.type === "ANCILLARY_FACTORY" || tile.economicStructure?.type === "ANCILLARY_DEPOT") delete tile.economicStructure;
    for (let i = 0; i < consumers.factories; i++) tiles.find(tile => tile.x === 9 + i && tile.y === 9)!.economicStructure = { ownerId: "p", type: "ANCILLARY_FACTORY", status: "active" };
    for (const [x, y] of ([[11, 10], [11, 11]] as const).slice(0, consumers.depots)) tiles.find(tile => tile.x === x && tile.y === y)!.economicStructure = { ownerId: "p", type: "ANCILLARY_DEPOT", status: "active" };
  }
  return new SimulationRuntime({ now, initialPlayers:new Map([["p",buildPlayer("p",{
    points:500,manpower,manpowerUpdatedAt:boundary,manpowerCapSnapshot:10000,landingReserveGranted:true,techIds:techs
  })]]), seedTiles:new Map(), initialState:{tiles: [afcModuleFixtureTile("p"), ...tiles],activeLocks:[]} });
}
const player = (runtime: SimulationRuntime) => runtime.exportState().players.find(entry => entry.id === "p")!;

describe("resource networks in the real runtime", () => {
  it("no longer pays Coin for biota or salvage", () => {
    const now=boundary;
    const baseline=fixture(false,()=>now),developed=fixture(true,()=>now);
    baseline.applyPassiveIncome(now,Number.MAX_SAFE_INTEGER); developed.applyPassiveIncome(now,Number.MAX_SAFE_INTEGER);
    expect(player(developed).incomePerMinute).toBeCloseTo(player(baseline).incomePerMinute!, 6);
  });
  it("reports every salvage site as working, and biota only when a large town needs it", () => {
    const status = (tier: "TOWN" | "CITY") => buildLivePlayerEconomySnapshot("p", fixture(true, () => boundary, 0, techIds, false, undefined, tier).exportState()).resourceSlots.bonusSupply!;
    for (const resource of NETWORK_RESOURCES) expect(status("TOWN").supply[resource]).toBe(1);
    expect(status("TOWN").used).toMatchObject({ PRECURSOR_SALVAGE: 1, LUXURY_BIOTA: 0 });
    expect(status("CITY").used.LUXURY_BIOTA).toBe(1);
  });
  it("an unruly Monumental City without biota gives Town manpower and shows the shortfall", () => {
    const unruly = player(fixture(false, () => boundary, 0, techIds, false, undefined, "METROPOLIS"));
    const town = player(fixture(false, () => boundary, 0, techIds, false, undefined, "TOWN"));
    expect(unruly.manpowerCap).toBe(town.manpowerCap);
    expect(unruly.manpowerRegenPerMinute).toBeCloseTo(town.manpowerRegenPerMinute!);
    expect(unruly.manpowerBreakdown?.cap.find(row => row.label === "Unruly town, short of biota (1)")?.amount).toBe(-(1350 - 300));
  });
  it("one developed biota site (2 of a Monumental City's 6 slots) lifts it a third of the way from Town to Monumental City manpower", () => {
    const supplied = player(fixture(true, () => boundary, 0, techIds, false, undefined, "METROPOLIS"));
    const unruly = player(fixture(false, () => boundary, 0, techIds, false, undefined, "METROPOLIS"));
    // Town 300, Monumental City 1350: 2/6 of the 1050 gap, plus the Depot's capacity bonus, which scales with the town's working capacity.
    expect(supplied.manpowerCap! - unruly.manpowerCap!).toBeGreaterThanOrEqual(350);
    expect(supplied.manpowerBreakdown?.cap.find(row => row.label === "Unruly town, short of biota (1)")?.amount).toBe(-700);
  });
  it("preserves deposits, installations and bonuses across snapshot recovery", () => {
    const runtime=fixture(true,()=>boundary);
    const before=player(runtime);
    const initialState=runtime.exportSnapshotSections().initialState;
    const recovered=new SimulationRuntime({now:()=>boundary,initialState,initialPlayers:createPlayersFromRecoveredState(initialState) ?? new Map(),seedTiles:new Map()});
    const after=player(recovered);
    expect(after.incomePerMinute).toBe(before.incomePerMinute);
    expect(after.manpowerRegenPerMinute).toBe(before.manpowerRegenPerMinute);
    expect(initialState.tiles.filter(tile=>NETWORK_RESOURCES.some(resource=>resource===tile.resource))).toHaveLength(2);
  });
  it("requires the resource technology and the matching site through the actual build command", async () => {
    let now=boundary;
    vi.useFakeTimers();
    const runtime=fixture(false,()=>now,500);
    const seen=collectEvents(runtime);
    runtime.submitCommand({commandId:"build-estate",sessionId:"s",playerId:"p",clientSeq:1,issuedAt:now,type:"BUILD_ECONOMIC_STRUCTURE",payloadJson:JSON.stringify({x:20,y:20,structureType:"CULTIVATION_ESTATE"})});
    await Promise.resolve();
    expect(seen.filter(event=>event.eventType==="COMMAND_REJECTED")).toEqual([]);
    const built=runtime.exportState().tiles.find(tile=>tile.x===20&&tile.y===20);
    expect(JSON.parse(built!.economicStructureJson!)).toMatchObject({type:"CULTIVATION_ESTATE",status:"under_construction",completesAt:boundary+structureBuildDurationMs("CULTIVATION_ESTATE")});
    now += structureBuildDurationMs("CULTIVATION_ESTATE");
    await vi.advanceTimersByTimeAsync(structureBuildDurationMs("CULTIVATION_ESTATE"));
    expect(player(runtime).effectiveNetworkSupply?.LUXURY_BIOTA).toBe(1);
    vi.useRealTimers();
    const locked=fixture(false,()=>now,500,new Set());
    const rejected=collectEvents(locked);
    locked.submitCommand({commandId:"locked-estate",sessionId:"s",playerId:"p",clientSeq:1,issuedAt:now,type:"BUILD_ECONOMIC_STRUCTURE",payloadJson:JSON.stringify({x:20,y:20,structureType:"CULTIVATION_ESTATE"})});
    await Promise.resolve();
    expect(rejected.some(event=>event.eventType==="COMMAND_REJECTED")).toBe(true);
  });
});
