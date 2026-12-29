import type { SimulationSeasonState } from "@border-empires/sim-protocol";

import { hasPlayerJoinedSeason, withPlayerJoinedSeason, isSeasonActive, isSeasonPending, isSeasonEnded } from "../season-lifecycle.js";
import { seasonIsAtPlayerCap } from "../season-join-capacity.js";
import { landingSiteAvailable } from "../landing-site-probe/landing-site-probe.js";
import { guestAllowanceIsFull, isSeasonGuest, resolveMaxSeasonGuests, seasonGuestCount, withSeasonGuest, withoutSeasonGuest } from "../season-guests/season-guests.js";
import { tryDrainDevQueue } from "../runtime-dev-queue-command-handlers.js";
import { emitPerConnectHellos } from "./per-connect-hellos.js";
import type { createSimulationMetrics } from "../metrics/metrics.js";
import type { SimulationRuntime } from "../runtime/runtime.js";

export const parseRallyAnchor = (value: string | undefined): { x: number; y: number } | undefined => {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(value) as { x?: unknown; y?: unknown };
    if (typeof parsed.x !== "number" || typeof parsed.y !== "number") return undefined;
    if (!Number.isInteger(parsed.x) || !Number.isInteger(parsed.y)) return undefined;
    return { x: parsed.x, y: parsed.y };
  } catch {
    return undefined;
  }
};

export type PrepareOrJoinDeps = {
  runtime: SimulationRuntime;
  log: { info: (payload: Record<string, unknown>, message: string) => void; error: (payload: Record<string, unknown>, message: string) => void };
  simulationMetrics: ReturnType<typeof createSimulationMetrics>;
  deleteCachedSnapshot: (playerId: string) => void;
  getSeasonState: () => SimulationSeasonState;
  setSeasonState: (seasonState: SimulationSeasonState) => void;
  maxSeasonPlayers: number;
  /** Defaults to SIMULATION_MAX_SEASON_GUESTS (see resolveMaxSeasonGuests). */
  maxSeasonGuests?: number;
};

type PrepareOrJoinRequest = { player_id: string; rally_anchor_json?: string; auth_kind?: string; reserved_place?: boolean };

const publishGuestCount = (deps: PrepareOrJoinDeps): void =>
  deps.simulationMetrics.setSimSeasonGuestPlayers(seasonGuestCount(deps.getSeasonState(), (id) => deps.runtime.hasPlayer(id)));

// PreparePlayer runs on every login, so it is where a guest's upgrade is
// noticed: a recorded guest logging in with a real account leaves the guest
// allowance. The reverse (a guest re-added) only repairs an entry a restart
// dropped before the next checkpoint persisted it. An empty auth_kind (a
// caller that doesn't know) changes nothing.
const syncGuestFlagOnPrepare = (deps: PrepareOrJoinDeps, playerId: string, authKind: string | undefined): void => {
  const seasonState = deps.getSeasonState();
  const recordedAsGuest = isSeasonGuest(seasonState, playerId);
  const isGuest = authKind === "guest";
  if (authKind === "account" && recordedAsGuest) {
    deps.setSeasonState(withoutSeasonGuest(seasonState, playerId));
    deps.simulationMetrics.incrementSimGuestUpgraded();
    deps.log.info({ playerId }, "guest upgraded to a full account");
  } else if (isGuest && !recordedAsGuest && deps.runtime.hasPlayer(playerId) && hasPlayerJoinedSeason(seasonState, playerId)) {
    deps.setSeasonState(withSeasonGuest(seasonState, playerId));
  }
  publishGuestCount(deps);
};

const spawnAndAnnounce = (
  deps: PrepareOrJoinDeps,
  playerId: string,
  rallyAnchor: { x: number; y: number } | undefined,
  logMessage: string,
  recordSpawnMetric = false,
  requireViableSite = false
): boolean => {
  const spawnStartedAt = Date.now();
  const spawned = deps.runtime.ensurePlayerHasSpawnTerritory(playerId, rallyAnchor, (outcome) => {
    deps.simulationMetrics.incrementSimRallySpawn();
    if (outcome.withinRadius) return;
    deps.simulationMetrics.incrementSimRallySpawnFallback();
    deps.log.info({ playerId, rallyAnchor, spawn: outcome.spawn, distance: outcome.distance }, "rally spawn landed outside the rally radius");
  }, { firstLandingOnly: true, ...(requireViableSite ? { requireViableSite: true } : {}), onAiHouseBandPick: (path) => deps.simulationMetrics.incrementSimSpawnAiBand(path) });
  // A refused first join created nothing, so there is nothing to announce.
  if (requireViableSite && !deps.runtime.hasPlayer(playerId)) return false;
  if (recordSpawnMetric) deps.simulationMetrics.observeSimPreparePlayerLatencyMs("spawn", Date.now() - spawnStartedAt);
  if (spawned) {
    deps.deleteCachedSnapshot(playerId);
    deps.log.info({ playerId }, logMessage);
  }
  announcePreparedPlayer(deps, playerId);
  return spawned;
};

/** What every prepared or freshly landed player gets: the AFC migration grant and the per-connect hellos. */
export const announcePreparedPlayer = (deps: Pick<PrepareOrJoinDeps, "runtime" | "log" | "deleteCachedSnapshot">, playerId: string): void => {
  // Migration for empires settled before AFCs existed (docs/manifest-afc-settlement-migration-plan.md).
  // A no-op for anyone who already has one -- including a player who was
  // JUST spawned above, whose brand-new AFC already satisfies the guard.
  const afcGranted = deps.runtime.ensurePlayerHasAfc(playerId);
  if (afcGranted) deps.deleteCachedSnapshot(playerId);
  emitPerConnectHellos(
    {
      resendReachForPlayer: (id) => deps.runtime.resendReachForPlayer(id),
      drainDevQueueForPlayer: (id) => tryDrainDevQueue(deps.runtime.devQueueCommandContext(), id),
      refreshResourceSlotCachesForPlayer: (id) => deps.runtime.refreshResourceSlotCachesForPlayer(id)
    },
    playerId,
    deps.log
  );
};

// PreparePlayer runs on every authenticated connection, so it must never
// silently admit a player who has not explicitly joined the active season —
// otherwise any reconnect after a season rollover would carry that player
// into the new season without them ever choosing to join it. Only a player
// already known to the runtime (an existing record) or explicitly recorded
// as joined (via JoinSeason) gets prepared/respawned here. It never spawns a
// genuinely new player, so the season player cap is not checked here — that
// gate belongs to JoinSeason, the only path that admits new players.
export const preparePlayerHandler = (
  deps: PrepareOrJoinDeps,
  call: { request: PrepareOrJoinRequest },
  callback: (
    error: Error | null,
    response: { ok: boolean; player_id: string; playerId?: string; spawned: boolean; joined: boolean; full?: boolean; pending?: boolean; scheduled_start_at?: number; season_started_at?: number }
  ) => void
): void => {
  const playerId = call.request.player_id;
  const prepareStartedAt = Date.now();
  const preparePlayerSlowLogMs = 250;
  let spawned = false;
  const seasonState = deps.getSeasonState();
  const joined = deps.runtime.hasPlayer(playerId) || hasPlayerJoinedSeason(seasonState, playerId);
  try {
    syncGuestFlagOnPrepare(deps, playerId, call.request.auth_kind);
    // A reconnecting client that hasn't joined the pending season yet needs
    // to know that up front, on this same PreparePlayer round trip -- not
    // discover it only after the client separately tries JOIN_SEASON and
    // gets rejected. Without this, every page reload during the pending
    // countdown showed the generic "Join Season?" prompt instead of jumping
    // straight back into the countdown lobby the player was already in.
    if (!joined && isSeasonPending(seasonState)) {
      const prepareDurationMs = Date.now() - prepareStartedAt;
      deps.simulationMetrics.observeSimPreparePlayerLatencyMs("prepare", prepareDurationMs);
      callback(null, {
        ok: true,
        player_id: playerId,
        playerId,
        spawned: false,
        joined: false,
        pending: true,
        ...(typeof seasonState.scheduledStartAt === "number" ? { scheduled_start_at: seasonState.scheduledStartAt } : {})
      });
      return;
    }
    if (isSeasonActive(seasonState) && joined) {
      spawned = spawnAndAnnounce(deps, playerId, parseRallyAnchor(call.request.rally_anchor_json), "spawned runtime territory for prepared player", true);
    }
    const prepareDurationMs = Date.now() - prepareStartedAt;
    deps.simulationMetrics.observeSimPreparePlayerLatencyMs("prepare", prepareDurationMs);
    if (spawned || prepareDurationMs >= preparePlayerSlowLogMs) {
      deps.log.info({ playerId, prepareDurationMs, spawned }, "prepare player completed");
    }
    // A not-yet-joined player's join screen states the contest day and late-join bonus from this.
    const seasonStartedAt = !joined && isSeasonActive(seasonState) ? { season_started_at: seasonState.startedAt } : {};
    callback(null, { ok: true, player_id: playerId, playerId, spawned, joined, ...seasonStartedAt });
  } catch (error) {
    deps.simulationMetrics.observeSimPreparePlayerLatencyMs("prepare", Date.now() - prepareStartedAt);
    deps.log.error({ playerId, error: error instanceof Error ? error.message : String(error) }, "prepare player failed");
    callback(error instanceof Error ? error : new Error("failed to prepare simulation player"), {
      ok: false,
      player_id: playerId,
      playerId,
      spawned,
      joined
    });
  }
};

/**
 * The lists a player is sent on connecting (live-subscribe-reach-push.ts), for one who joins afterwards. They connect
 * before they have a House, so that push found no player and sent nothing: a new House saw no regiments, and flags
 * that seemed to fill from its manpower and never did, until the page was reloaded (fast playtest 2026-12-29). A
 * failed push must not turn a finished join into an error.
 */
const pushListsAfterJoin = (deps: Pick<PrepareOrJoinDeps, "runtime" | "log">, playerId: string): void => {
  try {
    deps.runtime.resendSideTickersForPlayer(playerId);
  } catch (error) {
    deps.log.error({ playerId, error: error instanceof Error ? error.message : String(error) }, "push after join failed");
  }
};

// JoinSeason is the only path that records season membership and spawns a
// brand-new player's starting territory, so it is where the season player
// cap is enforced: a genuinely new player is turned away with full:true (and
// never recorded as joined) once the season is full, while a returning
// player who already has runtime territory is never blocked (see
// seasonIsAtPlayerCap).
export const joinSeasonHandler = (
  deps: PrepareOrJoinDeps,
  call: { request: PrepareOrJoinRequest },
  callback: (
    error: Error | null,
    response: { ok: boolean; player_id: string; playerId?: string; spawned: boolean; full?: boolean; guest_full?: boolean; pending?: boolean; scheduled_start_at?: number; no_landing_site?: boolean }
  ) => void
): void => {
  const playerId = call.request.player_id;
  try {
    const seasonState = deps.getSeasonState();
    if (isSeasonEnded(seasonState)) {
      callback(new Error("cannot join an ended season"), { ok: false, player_id: playerId, playerId, spawned: false });
      return;
    }
    if (isSeasonPending(seasonState)) {
      deps.log.info({ playerId, scheduledStartAt: seasonState.scheduledStartAt }, "join season rejected: season is pending");
      callback(null, {
        ok: true,
        player_id: playerId,
        playerId,
        spawned: false,
        pending: true,
        ...(typeof seasonState.scheduledStartAt === "number" ? { scheduled_start_at: seasonState.scheduledStartAt } : {})
      });
      return;
    }
    // Checked before the overall cap: a guest turned away here can still get
    // in by signing in with a real account, which the client offers next.
    const isGuest = call.request.auth_kind === "guest";
    const maxSeasonGuests = resolveMaxSeasonGuests(deps.maxSeasonGuests);
    if (isGuest && guestAllowanceIsFull(maxSeasonGuests, seasonState, deps.runtime, playerId)) {
      deps.simulationMetrics.incrementSimGuestJoinRejectedFull();
      deps.log.info({ playerId, maxSeasonGuests }, "join season rejected: guest allowance is full");
      callback(null, { ok: true, player_id: playerId, playerId, spawned: false, guest_full: true });
      return;
    }
    // A reserved place (turned away from the last contest for lack of a landing site) is not held to the cap.
    if (call.request.reserved_place !== true && seasonIsAtPlayerCap(deps.maxSeasonPlayers, deps.runtime, playerId)) {
      deps.log.info({ playerId, maxSeasonPlayers: deps.maxSeasonPlayers }, "join season rejected: season is full");
      callback(null, { ok: true, player_id: playerId, playerId, spawned: false, full: true });
      return;
    }
    // GDD §6, no landing site, no join: a brand-new House lands only on a
    // viable site and is recorded as joined only once it has landed. A
    // returning House (runtime record) keeps the old path and always lands.
    const rallyAnchor = parseRallyAnchor(call.request.rally_anchor_json);
    const isNewPlayer = !deps.runtime.hasPlayer(playerId);
    let spawned = false;
    if (isNewPlayer) {
      // On a full map every refused join would repeat the whole failing search;
      // the landing-site probe's cached answer (about a minute old at most) refuses at once.
      if (!landingSiteAvailable(deps.runtime)) {
        deps.log.info({ playerId }, "join season rejected: no viable landing site (cached)");
        callback(null, { ok: true, player_id: playerId, playerId, spawned: false, no_landing_site: true });
        return;
      }
      spawned = spawnAndAnnounce(deps, playerId, rallyAnchor, "spawned runtime territory for joined player", true, true);
      if (!deps.runtime.hasPlayer(playerId)) {
        deps.log.info({ playerId }, "join season rejected: no viable landing site");
        callback(null, { ok: true, player_id: playerId, playerId, spawned: false, no_landing_site: true });
        return;
      }
    }
    const joinedSeasonState = withPlayerJoinedSeason(deps.getSeasonState(), playerId);
    deps.setSeasonState(isGuest ? withSeasonGuest(joinedSeasonState, playerId) : joinedSeasonState);
    if (!isNewPlayer) spawned = spawnAndAnnounce(deps, playerId, rallyAnchor, "spawned runtime territory for joined player", true);
    if (isGuest) publishGuestCount(deps);
    pushListsAfterJoin(deps, playerId);
    callback(null, { ok: true, player_id: playerId, playerId, spawned });
  } catch (error) {
    deps.log.error({ playerId, error: error instanceof Error ? error.message : String(error) }, "join season failed");
    callback(error instanceof Error ? error : new Error("failed to join season"), { ok: false, player_id: playerId, playerId, spawned: false });
  }
};
