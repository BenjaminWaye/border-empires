import { landingProtection } from "./newcomer-protection/newcomer-protection-runtime.js";
import { emitStartingManifest } from "./starting-manifest/starting-manifest.js";
import { TOWN_REACH_RADIUS, WORLD_WIDTH, WORLD_HEIGHT, isAfcFootprintClear, wrapX, wrapY, type PlayerRespawnNotice, type PlayerRespawnReasonCode } from "@border-empires/shared";
import { STARTING_CAPITAL_MANPOWER_CAP, STARTING_MODULE_TECH_ID, TOWN_MANPOWER_BY_TIER, starterSiteQuality, type DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { buildRewritePlayerRespawnNotice, type PendingRespawnNoticeContext } from "./player-respawn-notice.js";
import { chooseLegacySpawnPlacement, RALLY_SPAWN_RADIUS, type LegacySpawnPlacementInput } from "./spawn-placement/spawn-placement.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import { hasBarbarianWithin } from "./spawn-placement/barbarian-proximity.js";
import type { SpawnSearchLookups } from "./spawn-placement/spawn-placement-index.js";
import { buildAiHouseBandPreference, type AiHouseBandPath, type AiHouseBandPreference } from "./spawn-placement/ai-house-band.js";
import { prepareAfcLandingFootprint } from "./afc-landing-footprint/afc-landing-footprint.js";
import { clearBarbariansAroundAfcLanding } from "./afc-landing-footprint/afc-landing-barbarian-clear.js";
import { clearWaystationsAroundAfcLanding, withoutLandingWaystation } from "./afc-landing-footprint/afc-landing-waystation-clear.js";
import { liveTile } from "./afc-landing-footprint/afc-landing-live-tile.js";
import { backfillMissingHouseModules, rebalanceOverfullAfcs } from "./afc-module-commissioning.js";
import { createHumanRuntimePlayer, isAiControlledActor } from "./runtime-player-factory.js";
import { createEmptyPlayerRuntimeSummary, type PlayerRuntimeSummary } from "./player-runtime-summary.js";
import type { RuntimePlayer, SimulationTileWireDelta } from "./runtime-types.js";
import { knockOutRecord } from "./knock-out-record/knock-out-record.js";
import { announceHouseFallen, type HouseTakenBy } from "./house-fallen/house-fallen-notice.js";
import { landFoundingAiAfc } from "./ai-house-founding/ai-house-founding.js";
import { queueLandingNotice } from "./landing-notice/landing-notice.js";
import type { CombatLockTileReader } from "./combat-lock-index/combat-lock-index.js";

export type { HouseTakenBy };

export type RuntimeRespawnContext = SpawnSearchLookups & {
  afcGlobalLosses?: () => number;
  afcUpgradeRuleset?: "afc-v1" | undefined;
  now: () => number;
  players: Map<string, RuntimePlayer>;
  tiles: Map<string, DomainTileState>;
  playerSummaries: Map<string, PlayerRuntimeSummary>;
  plannerPlayerTileCollectionVersionByPlayer: Map<string, number>;
  pendingRespawnNoticeByPlayerId: Map<string, PendingRespawnNoticeContext>;
  lastRespawnNoticeByPlayerId: Map<string, PlayerRespawnNotice>;
  pendingSettlementsByTile: ReadonlyMap<string, unknown>;
  locksByTile: CombatLockTileReader;
  rememberedAutomationVictoryPathByPlayer: Map<string, unknown>;
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  /** Invalidates terrain-derived caches after the AFC landing flattens mountains (same as REMOVE_MOUNTAIN). */
  bumpTerrainEpoch: () => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
  emitEvent: (event: SimulationEvent) => void;
  emitPlayerStateUpdate: (command: { commandId: string; playerId: string }) => void;
  scheduleAfter: (delayMs: number, task: () => void) => void;
  runtimeLogInfo: (payload: Record<string, unknown>, message: string) => void;
  incomePerMinuteForPlayer: (playerId: string) => number;
  respawnMinimumGold: number;
  playerManpowerCap?: (player: RuntimePlayer) => number;
  incrementAuthRecoveryRespawn: () => void;
  incrementAuthRecoveryRespawnGuarded: () => void;
  /** Grants the one-time landing reserve (base + late-join catch-up) a respawned empire lands with, same as a brand-new one. */
  grantLandingReserve?: (player: RuntimePlayer) => void;
  /** Who took the most of this player's land recently (elimination-captor.ts); named in the "empire fell" notice. */
  topCaptorOf?: (playerId: string) => string | undefined;
  /** Counts which AI House band rule placed a human landing that passes no onAiHouseBandPick of its own, e.g. a knock-out re-landing (sim_spawn_ai_band_*_total). */
  onAiHouseBandPick?: (path: AiHouseBandPath) => void;
};

// Keep an opening buffer without rejecting good food/town routes merely
// because an empire exists somewhere in a 100-tile-wide square.
const FAIR_SPAWN_SITE_MIN_SETTLED_DISTANCE = 10;

const isSpawnableTile = (ctx: RuntimeRespawnContext, blockedTileKeys: ReadonlySet<string>) => (x: number, y: number): boolean => {
  const tile = ctx.tiles.get(simulationTileKey(x, y));
  if (!tile || tile.terrain !== "LAND" || tile.ownerId || tile.town || tile.dockId) return false;
  if (blockedTileKeys.has(simulationTileKey(x, y))) return false;
  // Recheck the dry, unobstructed footprint against live tiles before using a roster site.
  if (!isAfcFootprintClear((nx, ny) => ctx.tiles.get(simulationTileKey(nx, ny)), x, y)) return false;
  // A neutral tile can already belong to a rival's reach. The AFC's opening
  // disk must be uncontested, otherwise nearby neutral goals cannot be claimed.
  for (let dy = -TOWN_REACH_RADIUS; dy <= TOWN_REACH_RADIUS; dy += 1) {
    for (let dx = -TOWN_REACH_RADIUS; dx <= TOWN_REACH_RADIUS; dx += 1) if (ctx.reachOwnerAt(wrapX(x + dx, WORLD_WIDTH), wrapY(y + dy, WORLD_HEIGHT))) return false;
  }
  return !ctx.hasNearbySettled(x, y, FAIR_SPAWN_SITE_MIN_SETTLED_DISTANCE) && Boolean(starterSiteQuality(ctx.tiles, x, y, WORLD_WIDTH, WORLD_HEIGHT, (nx, ny) => !blockedTileKeys.has(simulationTileKey(nx, ny)) && !ctx.reachOwnerAt(nx, ny)));
};

const terrainLookup = (ctx: RuntimeRespawnContext) => (x: number, y: number): DomainTileState["terrain"] | undefined =>
  ctx.tiles.get(simulationTileKey(x, y))?.terrain;

// The one input shape every spawn/respawn path hands chooseLegacySpawnPlacement.
const legacySpawnSearchInput = (
  ctx: RuntimeRespawnContext,
  playerId: string,
  blockedTileKeys: ReadonlySet<string>,
  rallyAnchor?: { x: number; y: number },
  viableOnly = false,
  existenceOnly = false
): LegacySpawnPlacementInput => ({
  playerId,
  ...(viableOnly ? { allowRivalReachRelaxation: false } : {}),
  ...(existenceOnly ? { existenceOnly: true } : {}),
  tiles: ctx.tiles.values(),
  blockedTileKeys,
  coastalLandKeys: ctx.coastalLandKeys(),
  hasNearbySettled: ctx.hasNearbySettled,
  hasNearbyTown: ctx.hasNearbyTown,
  hasNearbyFood: ctx.hasNearbyFood,
  terrainAt: terrainLookup(ctx),
  hasNearbyBarbarian: (x, y, radius) => hasBarbarianWithin(ctx.tiles, x, y, radius),
  reachOwnerAt: ctx.reachOwnerAt,
  onRivalReachRelaxed: () =>
    ctx.runtimeLogInfo(
      { type: "spawn_map_nearly_full", playerId, rallyAnchor: rallyAnchor ?? null },
      "spawn map nearly full: no open ground clear of rival reach, spawning inside it"
    ),
  ...(rallyAnchor ? { rallyAnchor } : {})
});

// The search alone, with no log line. claimFairSpawnSite never marks a site
// used, so this is also a side-effect-free probe (hasViableLandingSite).
const findStarterSpawn = (
  ctx: RuntimeRespawnContext, playerId: string, blockedTileKeys: ReadonlySet<string>, rallyAnchor: { x: number; y: number } | undefined, viableOnly: boolean,
  aiHouseBand?: AiHouseBandPreference, existenceOnly = false
): { fair: ReturnType<RuntimeRespawnContext["claimFairSpawnSite"]>; spawn: { x: number; y: number } | undefined } => {
  const fair = ctx.claimFairSpawnSite(isSpawnableTile(ctx, blockedTileKeys), rallyAnchor, aiHouseBand);
  return { fair, spawn: fair ?? chooseLegacySpawnPlacement(legacySpawnSearchInput(ctx, playerId, blockedTileKeys, rallyAnchor, viableOnly, existenceOnly)) };
};

// `viableOnly`: accept only a viable landing site -- a qualified fair-spawn
// roster site, or a legacy-search site whose AFC reach disk (plus one ring) is
// clear of every rival's reach. Without it a full map still yields a landing
// inside a rival's reach ("spawn map nearly full").
const chooseStarterSpawn = (
  ctx: RuntimeRespawnContext, playerId: string, blockedTileKeys: ReadonlySet<string>, rallyAnchor?: { x: number; y: number }, viableOnly = false,
  aiHouseBand?: { onPick?: (path: AiHouseBandPath) => void }
): { x: number; y: number } | undefined => {
  const preference = aiHouseBand && !rallyAnchor ? buildAiHouseBandPreference(ctx.players, (id) => ctx.summaryForPlayer(id).territoryTileKeys, playerId) : undefined;
  const { fair, spawn } = findStarterSpawn(ctx, playerId, blockedTileKeys, rallyAnchor, viableOnly, preference);
  if (spawn && fair?.aiHouseBand) aiHouseBand?.onPick?.(fair.aiHouseBand);
  if (spawn) {
    const quality = starterSiteQuality(ctx.tiles, spawn.x, spawn.y, WORLD_WIDTH, WORLD_HEIGHT, (x, y) => !blockedTileKeys.has(simulationTileKey(x, y)) && !ctx.reachOwnerAt(x, y));
    ctx.runtimeLogInfo({ type: "starter_spawn_placed", playerId, source: fair ? "qualified_roster" : "fallback", ...(fair?.rosterSource ? { rosterSource: fair.rosterSource } : {}), ...(fair?.aiHouseBand ? { aiHouseBand: fair.aiHouseBand } : {}), x: spawn.x, y: spawn.y, qualified: Boolean(quality), ...quality }, "starter spawn quality");
  }
  return spawn;
};

export const preparePlayerRespawnNotice = (
  ctx: RuntimeRespawnContext,
  playerId: string,
  reasonCode: PlayerRespawnReasonCode,
  triggerEvent: string,
  options?: { wasOnline?: boolean; withdrawn?: boolean; fellAtUnknown?: boolean }
): void => {
  const player = ctx.players.get(playerId);
  const territoryTiles = ctx.summaryForPlayer(playerId).territoryTileKeys.size;
  if (player?.isAi === true) return;
  // A withdrawal is the player's own choice: nobody "took" the empire.
  const fellToPlayerId = reasonCode === "eliminated" && !options?.withdrawn ? ctx.topCaptorOf?.(playerId) : undefined;
  const at = ctx.now();
  if (player && reasonCode === "eliminated" && !options?.fellAtUnknown) player.knockOut = knockOutRecord(at, fellToPlayerId, options?.withdrawn);
  ctx.pendingRespawnNoticeByPlayerId.set(playerId, {
    at,
    reasonCode,
    triggerEvent,
    previousTerritoryTiles: territoryTiles,
    previousTerritoryStrength: 0,
    previousExposure: 0,
    wasEliminated: false,
    respawnPending: territoryTiles === 0,
    ...(typeof options?.wasOnline === "boolean" ? { wasOnline: options.wasOnline } : {}),
    ...(fellToPlayerId ? { fellToPlayerId } : {}),
    ...(options?.withdrawn ? { withdrawn: true } : {}),
    ...(options?.fellAtUnknown ? { fellAtUnknown: true } : {})
  });
};

const respawnTileCoords = (spawnTileKey: string): { x?: number; y?: number } => {
  const [x, y] = spawnTileKey.split(",").map(Number);
  return x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : {};
};

/** `requested`: a Redeploy press, whose knock-out already announced the fall (no second email). */
export const finalizeRespawnNotice = (ctx: RuntimeRespawnContext, playerId: string, spawnTileKey: string, requested = false): void => {
  const pending = ctx.pendingRespawnNoticeByPlayerId.get(playerId);
  if (!pending) return;
  const player = ctx.players.get(playerId);
  const notice = buildRewritePlayerRespawnNotice({
    playerId,
    playerName: player?.name ?? playerId,
    context: pending,
    spawnTileKey: spawnTileKey as `${number},${number}`
  });
  ctx.lastRespawnNoticeByPlayerId.set(playerId, notice);
  ctx.pendingRespawnNoticeByPlayerId.delete(playerId);
  if (player) delete player.knockOut;
  ctx.emitEvent({
    eventType: "PLAYER_MESSAGE",
    commandId: `respawn-notice:${playerId}:${ctx.now()}`,
    playerId,
    messageType: "PLAYER_RESPAWNED",
    // x/y/fellToPlayerId feed the gateway's "empire fell" email (player-respawned-email.ts).
    payloadJson: JSON.stringify({
      reason: pending.reasonCode,
      ...respawnTileCoords(spawnTileKey),
      ...(pending.fellToPlayerId ? { fellToPlayerId: pending.fellToPlayerId } : {}),
      ...(pending.withdrawn ? { withdrawn: true } : {}),
      ...(requested ? { requested: true } : {})
    })
  });
};

/**
 * A human House just lost its last land and waits for its player to press Redeploy. The gateway's
 * "Empire Fell" email and ops alert go out now, while the player may be offline (no new start yet).
 */
const announceKnockOut = (ctx: RuntimeRespawnContext, playerId: string, commandId: string): void => {
  const pending = ctx.pendingRespawnNoticeByPlayerId.get(playerId);
  ctx.emitEvent({
    eventType: "PLAYER_MESSAGE",
    commandId: `knock-out-notice:${playerId}:${ctx.now()}`,
    playerId,
    messageType: "PLAYER_RESPAWNED",
    payloadJson: JSON.stringify({ reason: "eliminated", awaitingRedeploy: true, ...(pending ? { fellAt: pending.at } : {}), ...(pending?.fellToPlayerId ? { fellToPlayerId: pending.fellToPlayerId } : {}) })
  });
  ctx.runtimeLogInfo({ type: "player_eliminated", playerId, commandId, isAi: false }, "player eliminated — awaiting redeploy");
  // Its PLAYER_UPDATE carries landless: true, which opens the client's "Your empire fell" + Redeploy.
  ctx.emitPlayerStateUpdate({ commandId, playerId });
};

export type RallySpawnOutcome = {
  spawn: { x: number; y: number };
  distance: number;
  withinRadius: boolean;
};

export type SpawnTerritoryOptions = {
  /**
   * A first-time join (GDD §6): land only on a viable site (see
   * chooseStarterSpawn). When none exists, nothing is created -- no runtime
   * player record either -- so the caller can close joining.
   */
  requireViableSite?: boolean;
  /**
   * Changes nothing: returns whether a new House could land on a viable site
   * now. Backs the Sector board's "full" state (landing-site-probe.ts).
   */
  probeOnly?: boolean;
  /** Sign-in/join: land only a House with no runtime record yet (owner, 2026-11-29: redeploy is the player's choice). */
  firstLandingOnly?: boolean;
  /** Counts which AI House band rule placed a human landing (sim_spawn_ai_band_*_total). */
  onAiHouseBandPick?: (path: AiHouseBandPath) => void;
};

// Every human landing -- first join, sign-in, and each knock-out re-landing
// (respawnIfEliminated, respawnPlayerOnUnownedLand; owner, 2026-11-30) -- prefers
// a site 20-35 tiles from the nearest AI House (ai-house-band.ts); a rally anchor
// still wins. AI Houses keep the farthest-site pick. A join reports its pick
// through its own option; the knock-out paths report through the context.
const aiHouseBandFor = (ctx: RuntimeRespawnContext, playerId: string, options: SpawnTerritoryOptions = {}): { onPick?: (path: AiHouseBandPath) => void } | undefined => {
  const player = ctx.players.get(playerId);
  if (player && isAiControlledActor(playerId, player.isAi)) return undefined;
  const onPick = options.onAiHouseBandPick ?? ctx.onAiHouseBandPick;
  return onPick ? { onPick } : {};
};

const landingBlockedTileKeys = (ctx: RuntimeRespawnContext): Set<string> =>
  new Set<string>([...ctx.pendingSettlementsByTile.keys(), ...ctx.locksByTile.keys()]);

export const ensurePlayerHasSpawnTerritory = (
  ctx: RuntimeRespawnContext,
  playerId: string,
  rallyAnchor?: { x: number; y: number },
  onRallySpawnPlaced?: (outcome: RallySpawnOutcome) => void,
  options: SpawnTerritoryOptions = {}
): boolean => {
  if (options.probeOnly) return ctx.tiles.size > 0 && Boolean(findStarterSpawn(ctx, playerId, landingBlockedTileKeys(ctx), rallyAnchor, true, undefined, true).spawn);
  let player = ctx.players.get(playerId);
  // Sign-in and join land a House only once: a human House already in the contest lands again
  // only when its player presses Redeploy (REDEPLOY_HOUSE, respawnIfEliminated).
  if (options.firstLandingOnly && player && !player.isAi) return false;
  // Chosen before the player record exists, so a refused first join leaves no trace.
  let viableSite: { x: number; y: number } | undefined;
  // An unloaded world (no tiles) falls through to the guard below instead of reading as "no site".
  if (!player && options.requireViableSite && ctx.tiles.size > 0) {
    viableSite = chooseStarterSpawn(ctx, playerId, landingBlockedTileKeys(ctx), rallyAnchor, true, aiHouseBandFor(ctx, playerId, options));
    if (!viableSite) {
      ctx.runtimeLogInfo({ type: "join_no_viable_landing_site", playerId, rallyAnchor: rallyAnchor ?? null }, "join refused: no viable landing site");
      return false;
    }
  }
  if (!player) {
    player = createHumanRuntimePlayer(playerId);
    if (ctx.afcUpgradeRuleset) player.afcUpgradeRuleset = ctx.afcUpgradeRuleset;
    ctx.players.set(playerId, player);
    if (!ctx.playerSummaries.has(playerId)) {
      ctx.playerSummaries.set(playerId, createEmptyPlayerRuntimeSummary());
      ctx.plannerPlayerTileCollectionVersionByPlayer.set(playerId, 0);
    }
  }
  const territoryTiles = ctx.summaryForPlayer(playerId).territoryTileKeys.size;
  const hasPendingNotice = ctx.pendingRespawnNoticeByPlayerId.has(playerId);
  if (territoryTiles > 0) return false;
  // A knock-out that found no free landing site leaves its "eliminated" notice pending, so this landing is that
  // House's redeploy. A first landing has no such notice, and a withdrawal is the House's own choice. The notice
  // is rebuilt after a restart from the saved knock-out (knock-out-record.ts).
  const pendingNotice = ctx.pendingRespawnNoticeByPlayerId.get(playerId);
  const redeploy = pendingNotice?.reasonCode === "eliminated" && pendingNotice.withdrawn !== true;
  // World-sanity guard: territoryTiles reads 0 from the same in-memory
  // ctx.tiles map that backs every other tile-ownership check, so a genuine
  // zero for one player is trustworthy only if the world itself actually
  // loaded. If ctx.tiles is empty, startup recovery (or a mid-session
  // restore) has not populated territory data yet/failed to — placing a
  // fresh auth_recovery spawn here would silently overwrite the player's
  // real empire once the world does load. Refuse and surface it instead.
  if (ctx.tiles.size === 0) {
    ctx.incrementAuthRecoveryRespawnGuarded();
    ctx.runtimeLogInfo(
      { type: "auth_recovery_respawn_guarded", playerId, territoryTiles, worldTileCount: ctx.tiles.size },
      "skipped auth_recovery respawn: world tiles not loaded"
    );
    return false;
  }
  if (!player.isAi) {
    if (!hasPendingNotice) preparePlayerRespawnNotice(ctx, playerId, "auth_recovery", "ensure_player_has_spawn_territory");
    ctx.incrementAuthRecoveryRespawn();
  }
  ctx.rememberedAutomationVictoryPathByPlayer.delete(playerId);
  // A human House lands only on a viable site, a redeploy too (owner, 2026-11-27); with none it stays
  // landless, its notice pending, and the next login tries again. AI Houses keep the last-resort pass.
  const spawn = viableSite ?? chooseStarterSpawn(ctx, playerId, landingBlockedTileKeys(ctx), rallyAnchor, !player.isAi, aiHouseBandFor(ctx, playerId, options));
  if (!spawn) return false;
  const tileKey = simulationTileKey(spawn.x, spawn.y);
  const tile = ctx.tiles.get(tileKey);
  if (!tile || tile.terrain !== "LAND" || tile.ownerId) return false;
  // Automated Fabrication Complex (Phase 6, docs/manifest-tree-mapping-plan.md):
  // a House's opening tile is an AFC, not a SETTLEMENT-tier town. Its flat
  // baseline cap/regen/Coin contribution is added in runtime-manpower.ts and
  // the gold aggregation as a special case -- see the plan doc for why it is
  // NOT folded into the town-list-driven math.
  const spawnedTile: DomainTileState = {
    ...withoutLandingWaystation(tile),
    ownerId: playerId,
    ownershipState: "SETTLED",
    afc: { ownerId: playerId, status: "active", activatedAt: ctx.now(), landedAt: ctx.now(), modules: [STARTING_MODULE_TECH_ID], houseModules: [STARTING_MODULE_TECH_ID], ...landingProtection(player, !hasPendingNotice, ctx.now()) }
  };
  const commandId = `bootstrap-spawn:${playerId}:${ctx.now()}`;
  const flattenedTiles = prepareAfcLandingFootprint(ctx, spawn.x, spawn.y, commandId);
  const clearedBarbarianTiles = clearBarbariansAroundAfcLanding(ctx, spawn.x, spawn.y, commandId);
  const clearedWaystationTiles = clearWaystationsAroundAfcLanding(ctx, playerId, spawn.x, spawn.y, commandId);
  ctx.replaceTileState(tileKey, spawnedTile);
  if (redeploy) countRedeploy(player);
  finalizeRespawnNotice(ctx, playerId, tileKey);
  ctx.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId, ...(redeploy ? { redeployPlayerIds: [playerId] } : {}), tileDeltas: [spawnedTile, ...flattenedTiles, ...clearedBarbarianTiles, ...clearedWaystationTiles].map((deltaTile) => ctx.tileDeltaFromState(liveTile(ctx, deltaTile))) });
  emitStartingManifest(ctx, player, commandId);
  ctx.emitPlayerStateUpdate({ commandId, playerId });
  if (rallyAnchor && onRallySpawnPlaced) {
    // Measured from where the player actually landed, so it also catches the fair-spawn-site claim (which picks
    // the nearest site with no radius cap) and not only the legacy search's random fallback.
    const distance = Math.max(Math.abs(spawn.x - rallyAnchor.x), Math.abs(spawn.y - rallyAnchor.y));
    onRallySpawnPlaced({ spawn: { x: spawn.x, y: spawn.y }, distance, withinRadius: distance <= RALLY_SPAWN_RADIUS });
  }
  return true;
};

// Infrastructure repair never replaces a lost AFC: humans and AI commission one. It only lands a new AI House's first.
export const ensurePlayerHasAfc = (ctx: RuntimeRespawnContext, playerId: string): boolean => {
  if (landFoundingAiAfc(ctx, playerId)) return true;
  const player = ctx.players.get(playerId);
  if (player) {
    const state = player.afcRecovery ??= { globalLosses: ctx.afcGlobalLosses?.() ?? 0 };
    state.globalLosses = ctx.afcGlobalLosses?.() ?? state.globalLosses;
    if (ctx.summaryForPlayer(playerId).controlledAfcCount === 0 && ctx.summaryForPlayer(playerId).territoryTileKeys.size > 0) state.requiredSince ??= ctx.now();
  }
  return backfillHouseModules(ctx, playerId);
};

// Also moves House copies off an AFC still holding more than AFC_MODULE_SLOTS
// from before the cap existed (rebalanceOverfullAfcs).
const backfillHouseModules = (ctx: RuntimeRespawnContext, playerId: string): boolean => {
  const techIds = ctx.players.get(playerId)?.techIds;
  const delivery = { ...ctx, ownedAfcTileKeys: (id: string) => ctx.summaryForPlayer(id).ownedAfcTileKeys };
  const commandId = `afc-module-backfill:${playerId}:${ctx.now()}`;
  const rebalanced = rebalanceOverfullAfcs(ctx, delivery, playerId, commandId);
  const backfilled = techIds ? backfillMissingHouseModules(ctx, delivery, playerId, techIds, commandId) : false;
  return rebalanced || backfilled;
};

// Recovery may establish a foothold only for an empire with no surviving land.
// A failed town relocation must never manufacture a replacement AFC for an existing empire.
export const respawnPlayerOnUnownedLand = (ctx: RuntimeRespawnContext, playerId: string, commandId: string): boolean => {
  const actor = ctx.players.get(playerId);
  if (!actor || ctx.summaryForPlayer(playerId).territoryTileKeys.size > 0) return false;
  if (!actor.isAi && !ctx.pendingRespawnNoticeByPlayerId.has(playerId)) preparePlayerRespawnNotice(ctx, playerId, "auth_recovery", commandId, { wasOnline: true });
  const blockedTileKeys = new Set<string>([...ctx.pendingSettlementsByTile.keys(), ...ctx.locksByTile.keys()]);
  const spawn = chooseStarterSpawn(ctx, playerId, blockedTileKeys, undefined, !actor.isAi, aiHouseBandFor(ctx, playerId));
  if (!spawn) return false;
  const respawnedTileKey = simulationTileKey(spawn.x, spawn.y);
  const tile = ctx.tiles.get(respawnedTileKey);
  if (!tile || tile.terrain !== "LAND" || tile.ownerId || tile.town || tile.dockId) return false;
  // AFC replaces the SETTLEMENT-tier town on every spawn/respawn -- see the
  // comment in ensurePlayerHasSpawnTerritory above.
  const respawnedTile: DomainTileState = {
    ...withoutLandingWaystation(tile),
    ownerId: playerId,
    ownershipState: "SETTLED",
    afc: { ownerId: playerId, status: "active", activatedAt: ctx.now(), landedAt: ctx.now(), modules: [STARTING_MODULE_TECH_ID], houseModules: [STARTING_MODULE_TECH_ID] }
  };
  actor.manpower = Math.max(actor.manpower, STARTING_CAPITAL_MANPOWER_CAP);
  actor.points = Math.max(actor.points, ctx.respawnMinimumGold);
  const respawnCommandId = `${commandId}:respawn:${playerId}`;
  const flattenedTiles = prepareAfcLandingFootprint(ctx, spawn.x, spawn.y, respawnCommandId);
  const clearedBarbarianTiles = clearBarbariansAroundAfcLanding(ctx, spawn.x, spawn.y, respawnCommandId);
  const clearedWaystationTiles = clearWaystationsAroundAfcLanding(ctx, playerId, spawn.x, spawn.y, respawnCommandId);
  ctx.replaceTileState(respawnedTileKey, respawnedTile, respawnCommandId);
  finalizeRespawnNotice(ctx, playerId, respawnedTileKey);
  ctx.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: respawnCommandId, playerId, tileDeltas: [respawnedTile, ...flattenedTiles, ...clearedBarbarianTiles, ...clearedWaystationTiles].map((deltaTile) => ctx.tileDeltaFromState(liveTile(ctx, deltaTile))) });
  ctx.emitPlayerStateUpdate({ commandId: respawnCommandId, playerId });
  ctx.runtimeLogInfo(
    {
      type: "respawn_placed",
      playerId,
      commandId: respawnCommandId,
      tileKey: respawnedTileKey,
      goldIncomePerMinute: ctx.summaryForPlayer(playerId).goldIncomePerMinute,
      incomePerMinute: ctx.incomePerMinuteForPlayer(playerId)
    },
    "placed respawn settlement"
  );
  return true;
};

/** Counts one redeploy after a knock-out (DomainPlayer.redeploys); the caller marks the landing's TILE_DELTA_BATCH so recovery replays it. */
const countRedeploy = (player: { redeploys?: number }): void => {
  player.redeploys = (player.redeploys ?? 0) + 1;
};

/**
 * `voluntary`: the House chose Withdraw and redeploy, which lands the same way but is not counted as a redeploy.
 * `requested`: the player pressed Redeploy (REDEPLOY_HOUSE). A human House never lands otherwise: a knock-out
 * leaves it landless until its player chooses to redeploy (owner, 2026-11-29). AI Houses still land at once.
 * `takenBy`: the player whose action took the last land, who is told this House has fallen.
 */
export const respawnIfEliminated = (
  ctx: RuntimeRespawnContext, playerId: string, commandId: string, options?: { voluntary?: boolean; requested?: boolean; takenBy?: HouseTakenBy | undefined }
): void => {
  const actor = ctx.players.get(playerId);
  if (!actor) return;
  // Holding ground: commission a replacement or explicitly withdraw.
  if (ctx.summaryForPlayer(playerId).territoryTileKeys.size > 0) return;
  if (!actor.isAi && !ctx.pendingRespawnNoticeByPlayerId.has(playerId)) {
    preparePlayerRespawnNotice(ctx, playerId, "eliminated", commandId, { wasOnline: true });
  }
  announceHouseFallen(ctx, playerId, commandId, options?.takenBy);
  if (!isAiControlledActor(playerId, actor.isAi) && options?.voluntary !== true && options?.requested !== true) {
    announceKnockOut(ctx, playerId, commandId);
    return;
  }

  const barbTileCount = ctx.summaryForPlayer("barbarian-1").territoryTileKeys.size;
  ctx.runtimeLogInfo(
    { type: "player_eliminated", playerId, commandId, isAi: actor.isAi, barbTileCount },
    "player eliminated — attempting respawn"
  );

  const blockedTileKeys = new Set<string>([...ctx.pendingSettlementsByTile.keys(), ...ctx.locksByTile.keys()]);
  // Human redeploys need a viable site in the AI House band (see ensurePlayerHasSpawnTerritory); AI Houses keep the last resort.
  const spawn = chooseStarterSpawn(ctx, playerId, blockedTileKeys, undefined, !actor.isAi, aiHouseBandFor(ctx, playerId));
  if (!spawn) return;
  const respawnedTileKey = simulationTileKey(spawn.x, spawn.y);
  const tile = ctx.tiles.get(respawnedTileKey);
  if (!tile || tile.terrain !== "LAND" || tile.ownerId || tile.town || tile.dockId) return;
  // AFC replaces the SETTLEMENT-tier town on every spawn/respawn -- see the
  // comment in ensurePlayerHasSpawnTerritory above.
  const respawnedTile: DomainTileState = {
    ...withoutLandingWaystation(tile),
    ownerId: playerId,
    ownershipState: "SETTLED",
    afc: { ownerId: playerId, status: "active", activatedAt: ctx.now(), landedAt: ctx.now(), modules: [STARTING_MODULE_TECH_ID], houseModules: [STARTING_MODULE_TECH_ID] }
  };
  actor.manpower = Math.max(actor.manpower, STARTING_CAPITAL_MANPOWER_CAP);
  ctx.grantLandingReserve?.(actor);
  const landingManpower = actor.manpower;
  actor.points = Math.max(actor.points, ctx.respawnMinimumGold);
  const respawnCommandId = `${commandId}:respawn:${playerId}`;
  const flattenedTiles = prepareAfcLandingFootprint(ctx, spawn.x, spawn.y, respawnCommandId);
  const clearedBarbarianTiles = clearBarbariansAroundAfcLanding(ctx, spawn.x, spawn.y, respawnCommandId);
  const clearedWaystationTiles = clearWaystationsAroundAfcLanding(ctx, playerId, spawn.x, spawn.y, respawnCommandId);
  ctx.replaceTileState(respawnedTileKey, respawnedTile, respawnCommandId);
  const redeploy = options?.voluntary !== true;
  if (redeploy) countRedeploy(actor);
  // Tile/reach callbacks may refresh capacity while the landing is written.
  // An opening package includes the AFC baseline once, never another starting-capital refill.
  actor.manpower = landingManpower + (ctx.playerManpowerCap ? TOWN_MANPOWER_BY_TIER.SETTLEMENT.cap : 0);
  actor.manpowerCapSnapshot = ctx.playerManpowerCap?.(actor) ?? STARTING_CAPITAL_MANPOWER_CAP + TOWN_MANPOWER_BY_TIER.SETTLEMENT.cap;
  finalizeRespawnNotice(ctx, playerId, respawnedTileKey, options?.requested === true);
  ctx.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId: respawnCommandId,
    playerId,
    ...(redeploy ? { redeployPlayerIds: [playerId] } : {}),
    tileDeltas: [respawnedTile, ...flattenedTiles, ...clearedBarbarianTiles, ...clearedWaystationTiles].map((deltaTile) => ctx.tileDeltaFromState(liveTile(ctx, deltaTile)))
  });
  if (actor.isAi) return;
  queueLandingNotice(ctx.lastRespawnNoticeByPlayerId.get(playerId));
  ctx.emitPlayerStateUpdate({ commandId: respawnCommandId, playerId });
};
