import { describe, expect, it } from "vitest";

import { resolveInitialState, withLiveSubscribeRefresh } from "./initial-state.js";

describe("resolveInitialState", () => {
  it("prefers the authoritative simulation snapshot", () => {
    expect(
      resolveInitialState({
        playerId: "player-1",
        authoritativeSnapshot: { playerId: "player-1", tiles: [{ x: 10, y: 10, terrain: "LAND", ownerId: "player-1" }] },
        cachedSnapshot: { playerId: "player-1", tiles: [{ x: 0, y: 0, terrain: "LAND", ownerId: "player-2" }] },
        simulationSeedProfile: "default",
        allowCachedSnapshotFallback: false,
        allowSeedFallback: false
      })
    ).toEqual({
      playerId: "player-1",
      tiles: [{ x: 10, y: 10, terrain: "LAND", ownerId: "player-1" }]
    });
  });

  it("returns an empty snapshot when seed fallback is disabled and no authoritative tiles exist", () => {
    expect(
      resolveInitialState({
        playerId: "player-1",
        simulationSeedProfile: "default",
        allowCachedSnapshotFallback: false,
        allowSeedFallback: false
      })
    ).toEqual({
      playerId: "player-1",
      tiles: []
    });
  });

  it("preserves authoritative world status even when the bootstrap snapshot has no visible tiles", () => {
    expect(
      resolveInitialState({
        playerId: "player-1",
        authoritativeSnapshot: {
          playerId: "player-1",
          worldStatus: {
            leaderboard: {
              overall: [{ id: "ai-1", name: "Alden Vale", tiles: 1, incomePerMinute: 1, techs: 0, score: 4, rank: 1 }],
              byTiles: [{ id: "ai-1", name: "Alden Vale", value: 1, rank: 1 }],
              byIncome: [{ id: "ai-1", name: "Alden Vale", value: 1, rank: 1 }],
              byTechs: [{ id: "ai-1", name: "Alden Vale", value: 0, rank: 1 }]
            },
            seasonVictory: []
          },
          tiles: []
        },
        simulationSeedProfile: "season-20ai",
        allowCachedSnapshotFallback: false,
        allowSeedFallback: false
      })
    ).toEqual({
      playerId: "player-1",
      worldStatus: {
        leaderboard: {
          overall: [{ id: "ai-1", name: "Alden Vale", tiles: 1, incomePerMinute: 1, techs: 0, score: 4, rank: 1 }],
          byTiles: [{ id: "ai-1", name: "Alden Vale", value: 1, rank: 1 }],
          byIncome: [{ id: "ai-1", name: "Alden Vale", value: 1, rank: 1 }],
          byTechs: [{ id: "ai-1", name: "Alden Vale", value: 0, rank: 1 }]
        },
        seasonVictory: []
      },
      tiles: []
    });
  });

  it("uses cached snapshot only when non-authoritative fallback is enabled", () => {
    expect(
      resolveInitialState({
        playerId: "player-1",
        cachedSnapshot: { playerId: "player-1", tiles: [{ x: 3, y: 7, terrain: "LAND", ownerId: "player-1" }] },
        simulationSeedProfile: "default",
        allowCachedSnapshotFallback: true,
        allowSeedFallback: false
      })
    ).toEqual({
      playerId: "player-1",
      tiles: [{ x: 3, y: 7, terrain: "LAND", ownerId: "player-1" }]
    });
    expect(
      resolveInitialState({
        playerId: "player-1",
        cachedSnapshot: { playerId: "player-1", tiles: [{ x: 3, y: 7, terrain: "LAND", ownerId: "player-1" }] },
        simulationSeedProfile: "default",
        allowCachedSnapshotFallback: false,
        allowSeedFallback: false
      })
    ).toEqual({
      playerId: "player-1",
      tiles: []
    });
  });
});

describe("withLiveSubscribeRefresh", () => {
  const bootstrap = { playerId: "p1", tiles: [], player: { id: "p1", landless: false } } as never;

  // Regression (playtest run 6): a House knocked out after its bootstrap reply was built signed in with an explicit
  // landless:false, which also switched off the client's no-land fallback, so it loaded to "Map sync stalled".
  it("takes landless and its cause from the live subscribe cache", () => {
    const live = { playerId: "p1", tiles: [{ x: 1, y: 1, terrain: "LAND" }], player: { id: "p1", landless: true, landlessCause: { fellToPlayerId: "ai-3" } } } as never;
    const refreshed = withLiveSubscribeRefresh(bootstrap, live);
    expect(refreshed.player).toEqual({ id: "p1", landless: true, landlessCause: { fellToPlayerId: "ai-3" } });
    expect(refreshed.tiles).toEqual([{ x: 1, y: 1, terrain: "LAND" }]);
  });

  it("keeps the bootstrap player when the live cache has no landless, and the bootstrap state with no live cache", () => {
    const live = { playerId: "p1", tiles: [], player: { id: "p1" } } as never;
    expect(withLiveSubscribeRefresh(bootstrap, live).player).toEqual({ id: "p1", landless: false });
    expect(withLiveSubscribeRefresh(bootstrap, undefined)).toBe(bootstrap);
  });
});
