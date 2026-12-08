import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";

import { VisibilityCoverageTracker } from "../visibility-coverage-cache.js";
import { LANDMARK_PEEK_REASON } from "./landmark-peek.js";

type Tile = Pick<DomainTileState, "x" | "y" | "town" | "dockId" | "afc">;

const W = 40;
const H = 40;
const key = (x: number, y: number): string => `${x},${y}`;
const town = { type: "MARKET" } as unknown as DomainTileState["town"];
const afc = { ownerId: "p2" } as unknown as DomainTileState["afc"];

const setup = (landmarks: Tile[], allies: Record<string, string[]> = {}) => {
  const tiles = new Map<string, Tile>();
  for (const tile of landmarks) tiles.set(key(tile.x, tile.y), tile);
  const entered: string[] = [];
  const left: string[] = [];
  const firstSeen: string[] = [];
  const players = ["p1", "p2", "barbarian-1"];
  const coverage = new VisibilityCoverageTracker(W, H, {
    visionRadiusForPlayer: () => 0,
    getPlayer: (id) => ({ id, allies: new Set(allies[id] ?? []) }),
    settledTileKeysForPlayer: () => new Set(),
    frontierTileKeysForPlayer: () => new Set(),
    onFirstSeen: (viewer, tileKey) => firstSeen.push(`${viewer}:${tileKey}`),
    landmarkPeek: {
      tiles: () => tiles,
      viewerIds: () => players
    }
  });
  const callbacks = { onEnter: (viewer: string, tileKey: string) => entered.push(`${viewer}:${tileKey}`), onLeave: (viewer: string, tileKey: string) => left.push(`${viewer}:${tileKey}`) };
  const see = (viewer: string, x: number, y: number) => coverage.addTileVisionBonus(viewer, x, y, 0, callbacks);
  const unsee = (viewer: string, x: number, y: number) => coverage.removeTileVisionBonus(viewer, x, y, 0, callbacks);
  return { tiles, coverage, see, unsee, entered, left, firstSeen, callbacks };
};

describe("landmark peek", () => {
  it("reveals a town while one of its 8 neighbours is visible and hides it when the last one leaves", () => {
    const { coverage, see, unsee, entered, left } = setup([{ x: 10, y: 10, town }]);
    see("p1", 9, 9); // diagonal neighbour
    expect(coverage.isVisible("p1", key(10, 10))).toBe(true);
    expect(coverage.reasonsForTile("p1", key(10, 10)).has(LANDMARK_PEEK_REASON)).toBe(true);
    expect(entered).toContain("p1:10,10");
    see("p1", 11, 10);
    unsee("p1", 9, 9);
    expect(coverage.isVisible("p1", key(10, 10))).toBe(true);
    unsee("p1", 11, 10);
    expect(coverage.isVisible("p1", key(10, 10))).toBe(false);
    expect(left).toContain("p1:10,10");
    expect(coverage.landmarkPeekStats()).toMatchObject({ activePeeks: 0, addedTotal: 1, removedTotal: 1 });
  });

  it("covers docks and AFCs, and marks the peeked tile as seen (explored memory)", () => {
    const { coverage, see, firstSeen } = setup([{ x: 5, y: 5, dockId: "dock-1" }, { x: 20, y: 20, afc }]);
    see("p1", 5, 6);
    see("p1", 21, 21);
    expect(coverage.isVisible("p1", key(5, 5))).toBe(true);
    expect(coverage.isVisible("p1", key(20, 20))).toBe(true);
    expect(firstSeen).toContain("p1:5,5");
    expect(firstSeen).toContain("p1:20,20");
  });

  it("never peeks plain tiles or tiles two steps away", () => {
    const { coverage, see } = setup([{ x: 10, y: 10, town }]);
    see("p1", 8, 10);
    expect(coverage.isVisible("p1", key(10, 10))).toBe(false);
    expect(coverage.isVisible("p1", key(7, 10))).toBe(false);
    expect(coverage.landmarkPeekStats()?.activePeeks).toBe(0);
  });

  it("does not chain: a peeked town does not reveal the dock beside it", () => {
    const { coverage, see, unsee } = setup([{ x: 10, y: 10, town }, { x: 11, y: 10, dockId: "dock-1" }]);
    see("p1", 9, 10); // borders the town only
    expect(coverage.isVisible("p1", key(10, 10))).toBe(true);
    expect(coverage.isVisible("p1", key(11, 10))).toBe(false);
    // Real vision on the (already peeked) town now peeks the dock: the 1→2 refcount edge.
    see("p1", 10, 10);
    expect(coverage.isVisible("p1", key(11, 10))).toBe(true);
    // Losing that real vision drops the dock again but keeps the town (9,10 still borders it).
    unsee("p1", 10, 10);
    expect(coverage.isVisible("p1", key(11, 10))).toBe(false);
    expect(coverage.isVisible("p1", key(10, 10))).toBe(true);
    unsee("p1", 9, 10);
    expect(coverage.isVisible("p1", key(10, 10))).toBe(false);
  });

  it("keeps the peek when the landmark itself gains and loses real vision", () => {
    const { coverage, see, unsee } = setup([{ x: 10, y: 10, town }]);
    see("p1", 10, 11);
    see("p1", 10, 10);
    unsee("p1", 10, 10);
    expect(coverage.isVisible("p1", key(10, 10))).toBe(true);
    unsee("p1", 10, 11);
    expect(coverage.isVisible("p1", key(10, 10))).toBe(false);
  });

  it("follows an ally's shared vision, per viewer", () => {
    const { coverage } = setup([{ x: 10, y: 10, town }], { p1: ["p2"], p2: ["p1"] });
    coverage.tileOwnershipChanged(undefined, "p1", 10, 11);
    expect(coverage.isVisible("p1", key(10, 10))).toBe(true);
    expect(coverage.isVisible("p2", key(10, 10))).toBe(true);
  });

  it("gives barbarians no peek", () => {
    const { coverage, see } = setup([{ x: 10, y: 10, town }]);
    see("p1", 0, 0); // index the map
    coverage.addTemporaryRevealCells("barbarian-1", 10, 11, 0);
    expect(coverage.isVisible("barbarian-1", key(10, 10))).toBe(false);
  });

  it("peeks an AFC called down beside your vision and drops it when the AFC goes", () => {
    const { tiles, coverage, see, entered, left, callbacks } = setup([]);
    see("p1", 15, 15);
    const landed: Tile = { x: 16, y: 15, afc };
    tiles.set(key(16, 15), landed);
    coverage.landmarkTileChanged({ x: 16, y: 15 }, landed, callbacks);
    expect(coverage.isVisible("p1", key(16, 15))).toBe(true);
    expect(entered).toContain("p1:16,15");
    expect(coverage.isVisible("p2", key(16, 15))).toBe(false);
    const gone: Tile = { x: 16, y: 15 };
    tiles.set(key(16, 15), gone);
    coverage.landmarkTileChanged(landed, gone, callbacks);
    expect(coverage.isVisible("p1", key(16, 15))).toBe(false);
    expect(left).toContain("p1:16,15");
    expect(coverage.landmarkPeekStats()).toMatchObject({ landmarks: 0, activePeeks: 0 });
  });

  it("leaves peeks unchanged across a vision-radius resync", () => {
    let radius = 0;
    const tiles = new Map<string, Tile>([[key(10, 10), { x: 10, y: 10, town }]]);
    const settled = new Set([key(10, 12)]);
    const coverage = new VisibilityCoverageTracker(W, H, {
      visionRadiusForPlayer: () => radius,
      getPlayer: (id) => ({ id, allies: new Set() }),
      settledTileKeysForPlayer: () => settled,
      frontierTileKeysForPlayer: () => new Set(),
      landmarkPeek: { tiles: () => tiles, viewerIds: () => ["p1"] }
    });
    coverage.tileOwnershipChanged(undefined, "p1", 10, 12);
    expect(coverage.isVisible("p1", key(10, 10))).toBe(false);
    radius = 1;
    coverage.resyncVisionRadius("p1");
    expect(coverage.isVisible("p1", key(10, 10))).toBe(true);
    radius = 2;
    coverage.resyncVisionRadius("p1");
    expect(coverage.reasonsForTile("p1", key(10, 10)).has(LANDMARK_PEEK_REASON)).toBe(true);
    expect(coverage.landmarkPeekStats()?.activePeeks).toBe(1);
    radius = 0;
    coverage.resyncVisionRadius("p1");
    expect(coverage.isVisible("p1", key(10, 10))).toBe(false);
    expect(coverage.landmarkPeekStats()?.activePeeks).toBe(0);
  });

  it("reports a peek only through the transition callbacks of the call that caused it (boot seeding stays silent)", () => {
    const { coverage, entered, left } = setup([{ x: 10, y: 10, town }]);
    coverage.addTileVisionBonus("p1", 10, 11, 0); // seeding-style call: no callbacks
    expect(coverage.isVisible("p1", key(10, 10))).toBe(true);
    expect(entered).toEqual([]);
    coverage.removeTileVisionBonus("p1", 10, 11, 0);
    expect(coverage.isVisible("p1", key(10, 10))).toBe(false);
    expect(left).toEqual([]);
  });
});
