import { describe, expect, it, vi } from "vitest";
import { joinSeasonHandler, preparePlayerHandler } from "./prepare-and-join-player.js";
import { createInitialSeasonState } from "../season-lifecycle.js";

const buildDeps = (seasonState: ReturnType<typeof createInitialSeasonState>) => {
  // A landing creates the runtime record, as the real runtime does.
  const known = new Set<string>();
  return {
    runtime: {
      // The landing-site probe (probeOnly) creates nothing, as in the real runtime.
      ensurePlayerHasSpawnTerritory: vi.fn((playerId: string, _rally?: unknown, _onRally?: unknown, options?: { probeOnly?: boolean }) => {
        if (!options?.probeOnly) known.add(playerId);
        return true;
      }),
      ensurePlayerHasAfc: vi.fn(() => false),
      hasPlayer: vi.fn((playerId: string) => known.has(playerId)),
      humanPlayerCount: vi.fn(() => 0),
      resendSideTickersForPlayer: vi.fn()
    } as unknown as Parameters<typeof joinSeasonHandler>[0]["runtime"],
    log: { info: vi.fn(), error: vi.fn() },
    simulationMetrics: {
      observeSimPreparePlayerLatencyMs: vi.fn(),
      incrementSimRallySpawn: vi.fn(),
      incrementSimRallySpawnFallback: vi.fn(),
      setSimSeasonGuestPlayers: vi.fn(),
      incrementSimGuestUpgraded: vi.fn(),
      incrementSimGuestJoinRejectedFull: vi.fn()
    } as unknown as Parameters<typeof joinSeasonHandler>[0]["simulationMetrics"],
    deleteCachedSnapshot: vi.fn(),
    getSeasonState: () => seasonState,
    setSeasonState: vi.fn(),
    maxSeasonPlayers: 120
  };
};

describe("joinSeasonHandler pending season", () => {
  it("rejects with pending:true and scheduledStartAt, without recording membership or spawning", () => {
    const seasonState = createInitialSeasonState({
      seasonSequence: 1,
      rulesetId: "standard",
      worldSeed: 1,
      startedAt: 1_000_000,
      scheduledStartAt: 1_800_000_000_000
    });
    const deps = buildDeps(seasonState);
    const callback = vi.fn();

    joinSeasonHandler(deps, { request: { player_id: "new-player" } }, callback);

    expect(callback).toHaveBeenCalledWith(null, {
      ok: true,
      player_id: "new-player",
      playerId: "new-player",
      spawned: false,
      pending: true,
      scheduled_start_at: 1_800_000_000_000
    });
    expect(deps.setSeasonState).not.toHaveBeenCalled();
    expect(deps.runtime.ensurePlayerHasSpawnTerritory).not.toHaveBeenCalled();
  });

  it("joins normally once the season is active", () => {
    const seasonState = createInitialSeasonState({ seasonSequence: 1, rulesetId: "standard", worldSeed: 1, startedAt: 1_000_000 });
    const deps = buildDeps(seasonState);
    const callback = vi.fn();

    joinSeasonHandler(deps, { request: { player_id: "new-player" } }, callback);

    expect(deps.setSeasonState).toHaveBeenCalled();
    expect(deps.runtime.ensurePlayerHasSpawnTerritory).toHaveBeenCalled();
    expect(callback).toHaveBeenCalledWith(null, expect.objectContaining({ ok: true, spawned: true }));
  });
});

describe("preparePlayerHandler pending season", () => {
  // Regression test: a reconnecting client (page refresh, tab reopen) calls
  // PrepareLikeRpc on every authenticated connection, not JoinSeason. Before
  // this fix, preparePlayerHandler had no idea the season was pending -- it
  // just returned joined:false, indistinguishable from "you've simply never
  // joined". The gateway showed the generic "Join Season?" prompt and only
  // discovered the season was pending after the player clicked it and a
  // separate JoinSeason round trip came back rejected. This surfaces
  // pending/scheduled_start_at directly on the same PreparePlayer response.
  it("surfaces pending:true and scheduled_start_at for a not-yet-joined player when the season is pending", () => {
    const seasonState = createInitialSeasonState({
      seasonSequence: 1,
      rulesetId: "standard",
      worldSeed: 1,
      startedAt: 1_000_000,
      scheduledStartAt: 1_800_000_000_000
    });
    const deps = buildDeps(seasonState);
    const callback = vi.fn();

    preparePlayerHandler(deps, { request: { player_id: "waiting-player" } }, callback);

    expect(callback).toHaveBeenCalledWith(null, {
      ok: true,
      player_id: "waiting-player",
      playerId: "waiting-player",
      spawned: false,
      joined: false,
      pending: true,
      scheduled_start_at: 1_800_000_000_000
    });
    expect(deps.runtime.ensurePlayerHasSpawnTerritory).not.toHaveBeenCalled();
  });

  it("prepares normally (no pending fields) once the season is active", () => {
    const seasonState = createInitialSeasonState({ seasonSequence: 1, rulesetId: "standard", worldSeed: 1, startedAt: 1_000_000 });
    const deps = buildDeps(seasonState);
    deps.runtime.hasPlayer = vi.fn(() => true);
    const callback = vi.fn();

    preparePlayerHandler(deps, { request: { player_id: "returning-player" } }, callback);

    const [, response] = callback.mock.calls[0]!;
    expect(response).toMatchObject({ ok: true, joined: true, spawned: true });
    expect(response.pending).toBeUndefined();
  });

  // Regression test for the AFC settlement-migration grant
  // (docs/manifest-afc-settlement-migration-plan.md): every reconnect must
  // give a legacy (pre-AFC) empire a chance to pick one up, not just a
  // brand-new spawn -- so ensurePlayerHasAfc must be called on this same
  // path regardless of whether ensurePlayerHasSpawnTerritory itself spawned
  // anything this round.
  it("checks for a migration AFC grant on every active-season prepare, spawned or not", () => {
    const seasonState = createInitialSeasonState({ seasonSequence: 1, rulesetId: "standard", worldSeed: 1, startedAt: 1_000_000 });
    const deps = buildDeps(seasonState);
    deps.runtime.hasPlayer = vi.fn(() => true);
    deps.runtime.ensurePlayerHasSpawnTerritory = vi.fn(() => false); // already has territory -- not a fresh spawn
    deps.runtime.ensurePlayerHasAfc = vi.fn(() => true); // a legacy empire that just got migrated
    const callback = vi.fn();

    preparePlayerHandler(deps, { request: { player_id: "legacy-player" } }, callback);

    expect(deps.runtime.ensurePlayerHasAfc).toHaveBeenCalledWith("legacy-player");
    expect(deps.deleteCachedSnapshot).toHaveBeenCalledWith("legacy-player");
  });
});

describe("joinSeasonHandler rally spawn metrics", () => {
  const joinWithRallyOutcome = (outcome: { spawn: { x: number; y: number }; distance: number; withinRadius: boolean }) => {
    const seasonState = createInitialSeasonState({ seasonSequence: 1, rulesetId: "standard", worldSeed: 1, startedAt: 1_000_000 });
    const deps = buildDeps(seasonState);
    deps.runtime.ensurePlayerHasSpawnTerritory = vi.fn((_playerId, _anchor, onPlaced) => {
      onPlaced?.(outcome);
      return true;
    });
    joinSeasonHandler(deps, { request: { player_id: "friend", rally_anchor_json: JSON.stringify({ x: 10, y: 10 }) } }, vi.fn());
    return deps;
  };

  it("counts a rally spawn beside the inviter without flagging a fallback", () => {
    const deps = joinWithRallyOutcome({ spawn: { x: 11, y: 10 }, distance: 1, withinRadius: true });
    expect(deps.simulationMetrics.incrementSimRallySpawn).toHaveBeenCalledTimes(1);
    expect(deps.simulationMetrics.incrementSimRallySpawnFallback).not.toHaveBeenCalled();
  });

  it("counts and logs a fallback when the rally spawn landed outside the radius", () => {
    const deps = joinWithRallyOutcome({ spawn: { x: 100, y: 100 }, distance: 90, withinRadius: false });
    expect(deps.simulationMetrics.incrementSimRallySpawn).toHaveBeenCalledTimes(1);
    expect(deps.simulationMetrics.incrementSimRallySpawnFallback).toHaveBeenCalledTimes(1);
    expect(deps.log.info).toHaveBeenCalledWith(expect.objectContaining({ playerId: "friend", distance: 90 }), "rally spawn landed outside the rally radius");
  });
});
