import { CURRENT_WORLDGEN_VERSION, DEFAULT_AUTO_SETTLE_PREFS } from "@border-empires/shared";
import { STARTING_CAPITAL_MANPOWER_CAP, STARTING_GOLD, type DomainPlayer, type DomainTileState } from "@border-empires/game-domain";
import { createSeasonSeedWorld } from "../season-seed-world.js";
import { REGIMENTS_TEST_AI_PLAYERS, applyRegimentsTestKit } from "./regiments-test-kit.js";
import { regimentsTestRivalId } from "./regiments-test-rival.js";
import type { DockRouteDefinition } from "../dock-network/dock-network.js";

export const simulationTileKey = (x: number, y: number): string => `${x},${y}`;

/** "regiments-test" is season-20ai with player-1 set up to try regiments (regiments-test-kit.ts); local play only. */
export type SimulationSeedProfile = "default" | "stress-10ai" | "stress-20ai" | "stress-40ai" | "season-20ai" | "regiments-test";

export type SimulationSeedSummary = {
  profile: SimulationSeedProfile;
  humanPlayers: number;
  aiPlayers: number;
  totalTiles: number;
  totalSettledTiles: number;
  totalTownTiles: number;
  perPlayer: Array<{
    playerId: string;
    isAi: boolean;
    settledTiles: number;
    towns: number;
  }>;
};

export type SimulationSeedWorld = {
  players: Map<string, DomainPlayer>;
  tiles: Map<string, DomainTileState>;
  docks: DockRouteDefinition[];
  summary: SimulationSeedSummary;
};

const SIMULATION_PROFILE_WORLD_SEEDS = {
  default: 42,
  "stress-10ai": 1_010,
  "stress-20ai": 2_020,
  "stress-40ai": 4_040,
  "season-20ai": 22,
  "regiments-test": 22
} satisfies Record<SimulationSeedProfile, number>;

const createTown = (
  type: "MARKET" | "FARMING",
  populationTier: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS",
  name?: string
): NonNullable<DomainTileState["town"]> => ({
  type,
  populationTier,
  ...(name ? { name } : {})
});

const setTile = (tiles: Map<string, DomainTileState>, tile: DomainTileState): void => {
  tiles.set(simulationTileKey(tile.x, tile.y), tile);
};

const createPlayer = (id: string, isAi: boolean): DomainPlayer => ({
  id,
  isAi,
  name: id,
  points: STARTING_GOLD,
  manpower: STARTING_CAPITAL_MANPOWER_CAP,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>(),
  autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS },
  strategicResources: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 },
  strategicProductionPerMinute: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }
});

export const createSeedPlayers = (profile: SimulationSeedProfile = "default"): Map<string, DomainPlayer> => {
  if (profile === "default") {
    return new Map<string, DomainPlayer>([
      ["player-1", createPlayer("player-1", false)],
      ["player-2", createPlayer("player-2", true)]
    ]);
  }

  if (profile === "stress-10ai" || profile === "stress-20ai" || profile === "stress-40ai" || profile === "season-20ai" || profile === "regiments-test") {
    const aiPlayerCount =
      profile === "stress-10ai" ? 10
        : profile === "stress-20ai" ? 20
          : profile === "stress-40ai" ? 40
            : profile === "regiments-test" ? REGIMENTS_TEST_AI_PLAYERS
              : 20;
    const players = new Map<string, DomainPlayer>([
      ["player-1", createPlayer("player-1", false)],
      ["barbarian-1", createPlayer("barbarian-1", false)]
    ]);
    for (let index = 0; index < aiPlayerCount; index += 1) {
      const playerId = `ai-${index + 1}`;
      players.set(playerId, createPlayer(playerId, true));
    }
    return players;
  }

  return new Map<string, DomainPlayer>();
};

const openLandPatch = (originX: number, originY: number, size: number): Array<[string, DomainTileState]> =>
  Array.from({ length: size * size }, (_, index) => {
    const x = originX + (index % size);
    const y = originY + Math.floor(index / size);
    return [simulationTileKey(x, y), { x, y, terrain: "LAND" }];
  });

const createDefaultSeedWorld = (): SimulationSeedWorld => {
  const players = createSeedPlayers("default");
  const tiles = new Map<string, DomainTileState>([
    [simulationTileKey(10, 10), { x: 10, y: 10, terrain: "LAND", resource: "FARM", ownerId: "player-1", ownershipState: "SETTLED", town: createTown("FARMING", "SETTLEMENT", "Nauticus") }],
    [simulationTileKey(10, 11), { x: 10, y: 11, terrain: "LAND", ownerId: "player-2", ownershipState: "FRONTIER" }],
    [simulationTileKey(10, 12), { x: 10, y: 12, terrain: "LAND", resource: "TITANIUM" }],
    [simulationTileKey(9, 10), { x: 9, y: 10, terrain: "SEA", resource: "FISH" }],
    [simulationTileKey(11, 10), { x: 11, y: 10, terrain: "MOUNTAIN" }],
    // Keep a dry, feature-free AFC footprint available for the default
    // integration-test world. New players cannot land on or next to the
    // existing town, farm, or titanium node.
    [simulationTileKey(9, 11), { x: 9, y: 11, terrain: "LAND" }],
    [simulationTileKey(8, 11), { x: 8, y: 11, terrain: "LAND" }],
    [simulationTileKey(8, 12), { x: 8, y: 12, terrain: "LAND" }],
    // Open ground clear of every seeded empire's reach: the only viable
    // landing site (GDD §6). A first-time join refuses a site inside a
    // rival's reach, which covers every tile above. The sea tile makes the
    // patch coastal, which every spawn candidate must be. Kept far from the
    // small hand-built worlds runtime tests overlay on these seed tiles.
    ...openLandPatch(300, 150, 5),
    [simulationTileKey(299, 152), { x: 299, y: 152, terrain: "SEA" }]
  ]);

  return {
    players,
    tiles,
    docks: [],
    summary: {
      profile: "default",
      humanPlayers: 1,
      aiPlayers: 1,
      totalTiles: tiles.size,
      totalSettledTiles: 1,
      totalTownTiles: 1,
      perPlayer: [
        { playerId: "player-1", isAi: false, settledTiles: 1, towns: 1 },
        { playerId: "player-2", isAi: true, settledTiles: 0, towns: 0 }
      ]
    }
  };
};

const createStressSeedWorld = (
  aiPlayerCount: number,
  profile: Extract<SimulationSeedProfile, "stress-10ai" | "stress-20ai" | "stress-40ai">
): SimulationSeedWorld => {
  const players = createSeedPlayers(profile);
  const tiles = new Map<string, DomainTileState>();
  const perPlayer: SimulationSeedSummary["perPlayer"] = [];

  for (let x = 0; x < 12; x += 1) {
    for (let y = 0; y < 14; y += 1) {
      const isSea = x >= 8 || y >= 12;
      const isMountain = !isSea && x === 6 && y >= 2 && y <= 9;
      setTile(tiles, {
        x,
        y,
        terrain: isSea ? "SEA" : isMountain ? "MOUNTAIN" : "LAND",
        ...(isSea && (x + y) % 3 === 0 ? { resource: "FISH" as const } : {}),
        ...(!isSea && !isMountain && x === 1 && y === 8 ? { resource: "UMBRITE" as const } : {}),
        ...(!isSea && !isMountain && x === 3 && y === 2 ? { resource: "FARM" as const } : {}),
        ...(!isSea && !isMountain && x === 5 && y === 10 ? { resource: "TITANIUM" as const } : {})
      });
    }
  }

  const humanSettledTiles: Array<{ x: number; y: number }> = [];
  for (let x = 0; x < 5; x += 1) {
    for (let y = 0; y < 10; y += 1) {
      humanSettledTiles.push({ x, y });
    }
  }
  for (const tile of humanSettledTiles) {
    const isHomeTown = tile.x === 2 && tile.y === 4;
    setTile(tiles, {
      x: tile.x,
      y: tile.y,
      terrain: "LAND",
      ownerId: "player-1",
      ownershipState: tile.x === 4 ? "FRONTIER" : "SETTLED",
      ...(isHomeTown ? { town: createTown("FARMING", "SETTLEMENT", "Nauticus") } : {}),
      ...(tile.x === 0 && tile.y === 3 ? { resource: "FARM" as const } : {}),
      ...(tile.x === 1 && tile.y === 7 ? { resource: "UMBRITE" as const } : {}),
      ...(tile.x === 3 && tile.y === 8 ? { resource: "TITANIUM" as const } : {})
    });
  }
  perPlayer.push({
    playerId: "player-1",
    isAi: false,
    settledTiles: humanSettledTiles.length,
    towns: 3
  });

  for (let x = 25; x < 28; x += 1) {
    for (let y = 0; y < 3; y += 1) {
      setTile(tiles, {
        x,
        y,
        terrain: "LAND",
        ownerId: "barbarian-1",
        ownershipState: "SETTLED"
      });
    }
  }

  for (let index = 0; index < aiPlayerCount; index += 1) {
    const playerId = `ai-${index + 1}`;
    const column = index % 5;
    const row = Math.floor(index / 5);
    const baseX = 5 + (column * 24);
    const baseY = row * 14;
    let settledTiles = 0;
    let towns = 0;

    for (let x = 0; x < 20; x += 1) {
      for (let y = 0; y < 10; y += 1) {
        const worldX = baseX + x;
        const worldY = baseY + y;
        const townRowOffset = index === 0 ? 1 : 0;
        const isTownTile = x % 2 === 1 && y === ((Math.floor(x / 2) + townRowOffset) % 10) && towns < 10;
        setTile(tiles, {
          x: worldX,
          y: worldY,
          terrain: "LAND",
          ownerId: playerId,
          ownershipState: "SETTLED",
          ...(isTownTile ? { town: createTown(index % 2 === 0 ? "MARKET" : "FARMING", "SETTLEMENT", `${playerId.toUpperCase()}-${towns + 1}`) } : {}),
          ...(x === 0 && y === 0 ? { resource: "FARM" as const } : {}),
          ...(x === 6 && y === 1 ? { resource: "TITANIUM" as const } : {}),
          ...(x === 12 && y === 2 ? { resource: "UMBRITE" as const } : {})
        });
        settledTiles += 1;
        if (isTownTile) towns += 1;
      }
    }

    perPlayer.push({
      playerId,
      isAi: true,
      settledTiles,
      towns
    });
  }

  return {
    players,
    tiles,
    docks: [],
    summary: {
      profile,
      humanPlayers: 1,
      aiPlayers: aiPlayerCount,
      totalTiles: tiles.size,
      totalSettledTiles: perPlayer.reduce((sum, player) => sum + player.settledTiles, 0),
      totalTownTiles: perPlayer.reduce((sum, player) => sum + player.towns, 0),
      perPlayer
    }
  };
};

// createSeasonSeedWorld regenerates the full world map (~200k tiles) from
// scratch — a multi-second synchronous cost (3.4s on a loaded box in July,
// 30-45s on staging by October). The gateway used to call createSeedWorld()
// on every login purely as a fallback lookup table, so an unmemoized call
// here turned into a per-login full worldgen block on the gateway main thread
// (observed at 100+s under concurrent AI load). Cache the generated result.
// createSeedWorld hands back a DEEP clone: the sim
// runtime constructor mutates seed players/tiles in place (applyManpowerRegen,
// tile-merge), so a shared reference would let one runtime construction
// corrupt the cached template for the next. structuredClone (~110ms for
// 200k tiles) fully isolates every caller and is still ~30x cheaper than
// regenerating the world.
let cachedSeasonSeedWorld: ReturnType<typeof createSeasonSeedWorld> | undefined;
const generatedSeasonSeedWorld = (): ReturnType<typeof createSeasonSeedWorld> =>
  (cachedSeasonSeedWorld ??= createSeasonSeedWorld(SIMULATION_PROFILE_WORLD_SEEDS["season-20ai"], createPlayer));

const seasonSeedWorldFrom = (
  generated: ReturnType<typeof createSeasonSeedWorld>,
  copy: <T>(value: T) => T,
  profile: "season-20ai" | "regiments-test" = "season-20ai"
): SimulationSeedWorld => ({
  players: copy(generated.players),
  tiles: copy(generated.tiles),
  docks: copy(generated.docks),
  summary: {
    profile,
    humanPlayers: generated.humanPlayers,
    aiPlayers: generated.aiPlayers,
    totalTiles: generated.totalTiles,
    totalSettledTiles: generated.totalSettledTiles,
    totalTownTiles: generated.totalTownTiles,
    perPlayer: copy(generated.perPlayer)
  }
});

export const createSeedWorld = (profile: SimulationSeedProfile = "default"): SimulationSeedWorld => {
  if (profile === "stress-10ai") return createStressSeedWorld(10, "stress-10ai");
  if (profile === "stress-20ai") return createStressSeedWorld(20, "stress-20ai");
  if (profile === "stress-40ai") return createStressSeedWorld(40, "stress-40ai");
  if (profile === "season-20ai") return seasonSeedWorldFrom(generatedSeasonSeedWorld(), structuredClone);
  if (profile === "regiments-test") return regimentsTestSeedWorld();
  return createDefaultSeedWorld();
};

/**
 * The season-20ai map with only REGIMENTS_TEST_AI_PLAYERS AI Houses (owner 2026-12-23: "Fewer AI players", the
 * full 20 lagged the local server) and the regiments kit applied. Built fresh, never the cached world.
 */
const regimentsTestSeedWorld = (): SimulationSeedWorld => {
  const generated = createSeasonSeedWorld(SIMULATION_PROFILE_WORLD_SEEDS["regiments-test"], createPlayer, { aiPlayerCount: REGIMENTS_TEST_AI_PLAYERS });
  const world = seasonSeedWorldFrom(generated, (value) => value, "regiments-test");
  const rivalId = regimentsTestRivalId();
  applyRegimentsTestKit(world.players, world.tiles, Date.now(), world.players.get(rivalId) ?? createPlayer(rivalId, false));
  return world;
};

// Read-only view for callers that only look things up -- the gateway's INIT
// fallback fields (init-payload.ts, seed-fallback.ts). It shares one cached
// world instead of structuredClone-ing ~200k tiles on every login, and the
// gateway builds it at boot (warmGatewaySeedWorld) so no login pays the
// worldgen: lazily, the first login after each restart generated the whole
// season-20ai world on the gateway main thread (30-45s on staging,
// 2026-10-10), failing deploy probes and tripping the event-loop watchdog.
// Never mutate it; use createSeedWorld for a private, mutable copy.
export type SeedWorldTemplate = {
  readonly players: ReadonlyMap<string, Readonly<DomainPlayer>>;
  readonly tiles: ReadonlyMap<string, Readonly<DomainTileState>>;
  readonly docks: readonly Readonly<DockRouteDefinition>[];
  readonly summary: Readonly<SimulationSeedSummary>;
};
// Bounded: at most one entry per SimulationSeedProfile.
const seedWorldTemplates = new Map<SimulationSeedProfile, SeedWorldTemplate>();

export const readSeedWorldTemplate = (profile: SimulationSeedProfile = "default"): SeedWorldTemplate => {
  const cached = seedWorldTemplates.get(profile);
  if (cached) return cached;
  const template =
    profile === "season-20ai" ? seasonSeedWorldFrom(generatedSeasonSeedWorld(), (value) => value) : createSeedWorld(profile);
  seedWorldTemplates.set(profile, template);
  return template;
};

export const parseSimulationSeedProfile = (value: string | undefined): SimulationSeedProfile =>
  value === "stress-10ai" || value === "stress-20ai" || value === "stress-40ai" || value === "season-20ai" || value === "regiments-test" ? value : "default";

export const simulationWorldSeedForProfile = (profile: SimulationSeedProfile): number =>
  SIMULATION_PROFILE_WORLD_SEEDS[profile];

/**
 * The worldgen a seed profile's world was generated with, for its season
 * record: season-20ai is generated by createSeasonSeedWorld at the current
 * worldgen version (and may re-roll its seed), so its season must say so --
 * without it the season fell back to seed 0 / legacy v1 and the server's and
 * client's terrainAt drifted from the generated world (no edge rivers,
 * springs or river mountains locally). Undefined for the hand-built
 * profiles, which keep today's season.
 */
export const seedProfileWorldgen = (
  profile: SimulationSeedProfile | undefined
): { readonly worldSeed: number; readonly worldgenVersion: number } | undefined =>
  profile === "season-20ai" || profile === "regiments-test"
    ? {
        // The world actually generated in this process, if any (it may have
        // re-rolled its seed); never generated here just to read the seed --
        // a recovered season-20ai runtime doesn't otherwise need it.
        worldSeed: cachedSeasonSeedWorld?.worldSeed ?? SIMULATION_PROFILE_WORLD_SEEDS["season-20ai"],
        worldgenVersion: CURRENT_WORLDGEN_VERSION
      }
    : undefined;
