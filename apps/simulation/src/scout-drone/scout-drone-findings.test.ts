import { describe, expect, it } from "vitest";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { SCOUT_DRONE_VISION_RADIUS, SCOUT_FINDING_SITES_MAX_TILES } from "@border-empires/shared";

import { createScoutFindings } from "./scout-drone-findings.js";

const viewer = { id: "me", allies: new Set(["friend"]), techIds: new Set<string>() } as unknown as DomainPlayer;
const land = (x: number, y: number, extra: Partial<DomainTileState> = {}): DomainTileState => ({ x, y, terrain: "LAND", ...extra }) as DomainTileState;
const findingsOver = (list: DomainTileState[], width = 100, height = 60) =>
  createScoutFindings(() => new Map(list.map((t) => [`${t.x},${t.y}`, t])), width, height);

describe("scout drone findings sites", () => {
  it("records where each counted find is, grouped like the counts", () => {
    const findings = findingsOver([
      land(10, 10, { town: { type: "MARKET", populationTier: "TOWN" } as DomainTileState["town"] }),
      land(11, 10, { waystation: {} as DomainTileState["waystation"] }),
      land(9, 11, { resource: "FARM" }),
      land(9, 12, { resource: "FARM" }),
      land(12, 9, { ownerId: "barbarian-1" }),
      land(12, 12, { ownerId: "rival" }),
      land(8, 8, { ownerId: "friend", town: { type: "MARKET", populationTier: "TOWN" } as DomainTileState["town"] })
    ]);
    findings.observe(10, 10, viewer);
    const report = findings.counts();
    expect(report.towns).toBe(1);
    expect(report.sites).toEqual({
      towns: [{ x: 10, y: 10 }],
      docks: [],
      waystations: [{ x: 11, y: 10 }],
      planetaryDefense: [{ x: 12, y: 9 }],
      resources: { FARM: [{ x: 9, y: 11 }, { x: 9, y: 12 }] },
      empires: { rival: [{ x: 12, y: 12 }] }
    });
  });

  it("stores wrapped coordinates and caps each group while the count stays exact", () => {
    const farms = Array.from({ length: 7 }, (_, dy) => Array.from({ length: 7 }, (_, dx) => land((dx + 97) % 100, dy, { resource: "FARM" }))).flat();
    const findings = findingsOver(farms);
    findings.observe(0, 3, viewer);
    const report = findings.counts();
    expect(report.resourceTiles).toBe(49);
    expect(report.sites?.resources.FARM).toHaveLength(SCOUT_FINDING_SITES_MAX_TILES);
    expect(report.sites?.resources.FARM?.[0]).toEqual({ x: 97, y: 0 });
  });
});

describe("createScoutFindings tiles seen", () => {
  // Review 2026-11-21: the report card's "+N Tiles" was a client count of newly discovered tiles, which
  // mixed in other reveals and reset on reload. The server now counts what the drone itself saw.
  it("reports every tile the drone saw, each once, out and home", () => {
    const findings = createScoutFindings(() => new Map<string, DomainTileState>(), 100, 100);
    const viewer = { id: "me", allies: new Set<string>() } as unknown as DomainPlayer;
    findings.observe(10, 10, viewer);
    findings.observe(11, 10, viewer);
    findings.observe(10, 10, viewer);
    const side = 2 * SCOUT_DRONE_VISION_RADIUS + 1;
    expect(findings.counts().tilesSeen).toBe(side * side + side);
  });

  it("returns what each step newly found, never the same thing twice", () => {
    const tiles = new Map<string, DomainTileState>([
      ["12,10", { x: 12, y: 10, terrain: "LAND", dockId: "d1" } as DomainTileState],
      ["13,10", { x: 13, y: 10, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED" } as DomainTileState],
      ["14,10", { x: 14, y: 10, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED" } as DomainTileState]
    ]);
    const findings = createScoutFindings(() => tiles, 100, 100);
    const viewer = { id: "me", allies: new Set<string>() } as unknown as DomainPlayer;
    expect(findings.observe(10, 10, viewer)).toEqual([{ kind: "dock", x: 12, y: 10 }, { kind: "empire", x: 13, y: 10 }]);
    expect(findings.observe(11, 10, viewer)).toEqual([]);
  });
});

describe("createScoutFindings tiles explored", () => {
  // Playtest 2026-11-26: the report said "+160 Tiles" while Cartographer went from 901 to 929. tilesSeen
  // counts known ground too; tilesExplored counts what Cartographer adds, so the card reports that.
  it("counts only the tiles the flight's reveal showed for the first time", () => {
    const findings = createScoutFindings(() => new Map<string, DomainTileState>(), 100, 100, true);
    const viewer = { id: "me", allies: new Set<string>() } as unknown as DomainPlayer;
    for (let y = 7; y <= 13; y += 1) for (let x = 11; x <= 12; x += 1) findings.noteFirstSighting(`${x},${y}`);
    findings.observe(10, 10, viewer);
    const side = 2 * SCOUT_DRONE_VISION_RADIUS + 1;
    const report = findings.counts();
    expect(report.tilesSeen).toBe(side * side);
    expect(report.tilesExplored).toBe(2 * side);
  });

  it("reports zero over ground the viewer already knew, and nothing without explored memory", () => {
    const viewer = { id: "me", allies: new Set<string>() } as unknown as DomainPlayer;
    const known = createScoutFindings(() => new Map<string, DomainTileState>(), 100, 100, true);
    known.observe(10, 10, viewer);
    expect(known.counts().tilesExplored).toBe(0);
    const legacy = createScoutFindings(() => new Map<string, DomainTileState>(), 100, 100);
    legacy.observe(10, 10, viewer);
    expect(legacy.counts().tilesExplored).toBeUndefined();
  });
});

// Six-player playtest 2026-12-31, pt-explorer: the report listed grain and an orchid but not the relic it flew over.
describe("a relic under the drone", () => {
  it("is counted, placed, popped over the map and the report's main find", () => {
    const findings = findingsOver([
      land(10, 10, { town: { type: "MARKET", populationTier: "TOWN" } as DomainTileState["town"] }),
      land(11, 11, { naturalWonder: { type: "FOUNDRY_HEART" } as DomainTileState["naturalWonder"] })
    ]);
    expect(findings.observe(10, 10, viewer)).toContainEqual({ kind: "relic", x: 11, y: 11 });
    expect(findings.counts()).toMatchObject({ relics: 1, sites: { relics: [{ x: 11, y: 11 }] }, focusX: 11, focusY: 11 });
  });
});
