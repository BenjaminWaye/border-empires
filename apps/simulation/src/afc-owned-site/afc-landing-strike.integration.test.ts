import { describe, expect, it } from "vitest";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";

const flush = async (): Promise<void> => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

// Owner decision 2026-12-19: a Build AFC landing blows up buildings in its 3×3 footprint (yours and
// hostile Houses') and takes hostile land there; towns, allies' land and the like still block it.
// House "p" owns 10..18 SETTLED with an AFC at (12,12); the new AFC lands at (15,15). House "r"
// (hostile) and "a" (p's ally) own whatever `extra` places.
const fixture = (extra: Array<Partial<DomainTileState> & { x: number; y: number }>) => {
  const tiles: DomainTileState[] = [];
  for (let x = 5; x <= 25; x++) for (let y = 5; y <= 25; y++) {
    tiles.push({ x, y, terrain: "LAND", ...(x >= 10 && x <= 18 && y >= 10 && y <= 18 ? { ownerId: "p", ownershipState: "SETTLED" as const } : {}) });
  }
  tiles.find((t) => t.x === 12 && t.y === 12)!.afc = { ownerId: "p", status: "active", activatedAt: 0 };
  for (const patch of extra) Object.assign(tiles.find((t) => t.x === patch.x && t.y === patch.y)!, patch);
  const runtime = new SimulationRuntime({
    now: () => 1_000,
    scheduleAfter: (delay, callback) => { if (delay === 0) callback(); },
    initialPlayers: new Map([
      ["p", buildPlayer("p", { points: 100_000, manpower: 1000, landingReserveGranted: true, allies: new Set(["a"]) })],
      ["r", buildPlayer("r")],
      ["a", buildPlayer("a", { allies: new Set(["p"]) })]
    ]),
    seedTiles: new Map(),
    initialState: { tiles, activeLocks: [] }
  });
  const events = collectEvents(runtime);
  const build = async (): Promise<void> => {
    runtime.submitCommand({ type: "BUILD_AFC" as CommandEnvelope["type"], commandId: "build-afc", playerId: "p", sessionId: "s", clientSeq: 1, issuedAt: 1_000, payloadJson: JSON.stringify({ x: 15, y: 15 }) });
    await flush();
  };
  const at = (x: number, y: number) => runtime.exportState().tiles.find((t) => t.x === x && t.y === y);
  const rejected = () => events.some((e) => e.eventType === "COMMAND_REJECTED" && e.commandId === "build-afc");
  const rejection = () => events.find((e) => e.eventType === "COMMAND_REJECTED" && e.commandId === "build-afc");
  const playerUpdateFor = (playerId: string) => events.some((e) => e.eventType === "PLAYER_MESSAGE" && e.messageType === "PLAYER_UPDATE" && e.playerId === playerId);
  return { build, at, rejected, rejection, playerUpdateFor };
};

const rivalBeacon = { x: 16, y: 16, ownerId: "r", ownershipState: "SETTLED" as const, economicStructure: { ownerId: "r", type: "RELAY_BEACON" as const, status: "active" as const } };

describe("AFC landing strike", () => {
  it("blows up a hostile Relay Beacon in the footprint and takes its tile", async () => {
    const f = fixture([rivalBeacon]);
    await f.build();
    expect(f.rejected()).toBe(false);
    expect(f.at(15, 15)?.afcJson).toContain('"status":"active"');
    expect(f.at(16, 16)?.economicStructureJson).toBeUndefined();
    expect(f.at(16, 16)).toMatchObject({ ownerId: "p", ownershipState: "SETTLED" });
  });

  // Owner decision 2026-12-19: a landing never destroys a fort anywhere in the 3×3.
  it("demolishes your own buildings in the footprint but keeps every fort of yours", async () => {
    const f = fixture([
      { x: 14, y: 15, economicStructure: { ownerId: "p", type: "MANUFACTORY", status: "active" } },
      { x: 15, y: 15, fort: { ownerId: "p", status: "active", variant: "PALISADE" } },
      { x: 16, y: 14, fort: { ownerId: "p", status: "active", variant: "FORT" } }
    ]);
    await f.build();
    expect(f.rejected()).toBe(false);
    expect(f.at(14, 15)?.economicStructureJson).toBeUndefined();
    expect(f.at(15, 15)?.fortJson).toContain('"variant":"PALISADE"');
    expect(f.at(16, 14)?.fortJson).toContain('"variant":"FORT"');
  });

  it("captures a hostile fort in the footprint with its tile instead of destroying it", async () => {
    const f = fixture([{ x: 14, y: 14, ownerId: "r", ownershipState: "SETTLED", fort: { ownerId: "r", status: "active", variant: "THUNDER_BASTION" } }]);
    await f.build();
    expect(f.rejected()).toBe(false);
    expect(f.at(14, 14)).toMatchObject({ ownerId: "p", ownershipState: "SETTLED" });
    expect(JSON.parse(f.at(14, 14)?.fortJson ?? "{}")).toMatchObject({ ownerId: "p", variant: "THUNDER_BASTION" });
    expect(f.playerUpdateFor("r")).toBe(true);
  });

  it("refreshes the player state of a House that only loses land", async () => {
    const f = fixture([{ x: 14, y: 16, ownerId: "r", ownershipState: "SETTLED" }]);
    await f.build();
    expect(f.rejected()).toBe(false);
    expect(f.at(14, 16)).toMatchObject({ ownerId: "p" });
    expect(f.playerUpdateFor("r")).toBe(true);
  });

  it("refuses a footprint that touches an ally's land or a town, and leaves everything standing", async () => {
    const ally = fixture([{ ...rivalBeacon, ownerId: "a", economicStructure: { ...rivalBeacon.economicStructure, ownerId: "a" } }]);
    await ally.build();
    expect(ally.rejected()).toBe(true);
    expect(ally.at(16, 16)).toMatchObject({ ownerId: "a" });
    expect(ally.at(16, 16)?.economicStructureJson).toContain("RELAY_BEACON");

    const town = fixture([rivalBeacon, { x: 14, y: 14, ownerId: "r", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "TOWN" } }]);
    await town.build();
    expect(town.rejected()).toBe(true);
    expect(JSON.stringify(town.rejection())).toContain("A town is inside the 3×3 landing zone");
    expect(town.at(16, 16)?.economicStructureJson).toContain("RELAY_BEACON");
  });

  // Review of #3350: every fort tile in the landing zone joins the AFC; a half-built rival fort goes.
  it("settles your own frontier fort tile, claims your fort on a rival's tile, and destroys an unfinished rival fort", async () => {
    const f = fixture([
      { x: 14, y: 14, ownershipState: "FRONTIER", fort: { ownerId: "p", status: "active", variant: "PALISADE" } },
      { x: 16, y: 16, ownerId: "r", ownershipState: "SETTLED", fort: { ownerId: "p", status: "active", variant: "FORT" } },
      { x: 14, y: 16, ownerId: "r", ownershipState: "SETTLED", fort: { ownerId: "r", status: "under_construction", variant: "PALISADE" } }
    ]);
    await f.build();
    expect(f.rejected()).toBe(false);
    expect(f.at(14, 14)).toMatchObject({ ownerId: "p", ownershipState: "SETTLED" });
    expect(f.at(14, 14)?.fortJson).toContain('"variant":"PALISADE"');
    expect(f.at(16, 16)).toMatchObject({ ownerId: "p", ownershipState: "SETTLED" });
    expect(f.at(16, 16)?.fortJson).toContain('"variant":"FORT"');
    expect(f.at(14, 16)?.fortJson).toBeUndefined();
    expect(f.at(14, 16)).toMatchObject({ ownerId: "p" });
  });

  it("refreshes the House whose fort stood on the builder's own land", async () => {
    const f = fixture([{ x: 14, y: 14, fort: { ownerId: "r", status: "active", variant: "PALISADE" } }]);
    await f.build();
    expect(f.rejected()).toBe(false);
    expect(JSON.parse(f.at(14, 14)?.fortJson ?? "{}")).toMatchObject({ ownerId: "p" });
    expect(f.playerUpdateFor("r")).toBe(true);
  });
});
