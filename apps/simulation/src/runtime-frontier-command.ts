import { attackAlertEvent } from "./attack-alert/attack-alert-event.js";
import { attackFundingRefusal } from "./muster-siege-guard/muster-siege-guard.js";
import { noteUnfundedAttack } from "./muster-own-order-hold/muster-own-order-hold.js";
import { isAlliedFlagLaunchOrigin, isBlockedByHostTreaty } from "./allied-flag-supply/allied-flag-supply.js";
import { activeRelicTiles, consumeBattleRelics, type RelicMutationContext } from "./runtime-relics.js";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import { aiNameFromStored, PLANETARY_DEFENSE_DISPLAY_NAME, type DockLandingIndex } from "@border-empires/shared";
import type { DomainTileState, FrontierCommandType } from "@border-empires/game-domain";
import {
  validateFrontierCommand
} from "@border-empires/game-domain";
import {
  FRONTIER_CLAIM_COST,
  MUSTER_ATTACK_COST,
  anonymizedEmpireNameForId,
  frontierClaimDurationMsAt,
  isOpaquePlayerId
} from "@border-empires/shared";
import { armyPaceMs } from "./regiments/regiment-march-pace.js";
import { isFrontierAdjacent } from "./frontier-adjacency/frontier-adjacency.js";
import { superTileActionTarget } from "./landmark-super-tile/landmark-super-tile.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import { musterTransitMs, musterTransitRoute } from "./muster-transit-delay/muster-transit-delay.js";
import { campMarchOrigin, type CampMarch } from "./planetary-defense-camps/camp-march.js";
import { parseFrontierPayload } from "./runtime-command-parsers.js";
import { isAlliedOrTruced } from "./runtime-player-factory.js";
import { lockSourceFromSessionId } from "./runtime-types.js";
import type { ActiveAetherBridgeView, LockRecord, LockedCombatResolution, RuntimePlayer } from "./runtime-types.js";
import { isAetherBridgeCrossingTarget, isDockCrossingTarget, type DockCrossingOrigin } from "./runtime/runtime-crossing.js";
import type { LockedCombatInput } from "./runtime-combat-support.js";
import { additiveEffectForPlayer } from "./tech-domain-bridge/tech-domain-bridge.js";
import { expandManpowerPriceAt } from "./expand-manpower-price/expand-manpower-price.js";
import type { ExpandPriceAnchor } from "@border-empires/shared";
import { CombatLockIndex } from "./combat-lock-index/combat-lock-index.js";

// Floor so a stacked attackResolveSpeedReduceMs effect (e.g. Steam Vanguard)
// can never make an ATTACK resolve instantly or negatively.
const MIN_ATTACK_RESOLVE_MS = 5_000;

export type MusterSourceResult = { sourceKey: string; available: number };

/**
 * Resolves the attacker name shown in the defender's ATTACK_ALERT (in-app
 * overlay and email). Falls back to an anonymized "Empire XXXXXX" label for
 * opaque player IDs (e.g. raw Firebase UIDs) instead of leaking the ID.
 */
export const attackAlertDisplayName = (playerId: string, actorName?: string): string => {
  // The barbarian system player keeps whatever name its season saved ("Planetary
  // Defense", "Barbarians"); players always see the current faction name.
  if (playerId.startsWith("barbarian")) return PLANETARY_DEFENSE_DISPLAY_NAME;
  const name = aiNameFromStored(playerId, actorName); // an AI's placeholder or pre-House name becomes its House name
  if (name && name !== playerId) return name;
  return isOpaquePlayerId(playerId) ? anonymizedEmpireNameForId(playerId) : playerId;
};

// Total EXPAND claim duration for a target tile -- delegates to the shared
// formula so both the lock-creation path (below) and the rush-buy handler
// (runtime-rush-buy-command.ts) recompute the exact same value from a
// tile's coordinates rather than needing to store it on LockRecord.
export const frontierClaimDurationMsForCoords = frontierClaimDurationMsAt;

export type RuntimeFrontierCommandContext = {
  relicContext?: RelicMutationContext;
  now: () => number;
  players: Map<string, RuntimePlayer>;
  tiles: Map<string, DomainTileState>;
  locksByTile: CombatLockIndex;
  locksByCommandId: Map<string, LockRecord>;
  musterReservedByKey: Map<string, number>;
  rejectCommand: (command: CommandEnvelope, code: string, message: string) => void;
  applyManpowerRegen: (player: RuntimePlayer) => void;
  emitEvent: (event: SimulationEvent) => void;
  emitPlayerStateUpdate: (command: Pick<CommandEnvelope, "commandId" | "playerId">) => void;
  commandTrace: ((sample: Record<string, unknown>) => void) | undefined;
  onMusterRemoteBlocked: (() => void) | undefined;
  onMusterRemoteAttack: (() => void) | undefined;
  onMusterRemoteBlockedBarbarian: (() => void) | undefined;
  musterTilesByOwner: ReadonlyMap<string, ReadonlySet<string>>;
  musterAdvanceCooldowns: Map<string, number>;
  scheduleLockResolution: (lock: LockRecord) => void;
  // Freezes the target tile's development (cancels a pending SETTLE, pauses
  // an under_construction build) for the life of an accepted ATTACK lock; see
  // attack-development-hold.ts.
  holdDevelopmentForAttack: (lock: LockRecord) => void;
  adjacentTileStates: (x: number, y: number) => DomainTileState[];
  findOwnedDockOriginForCrossing: (playerId: string, x: number, y: number) => DockCrossingOrigin | undefined;
  findOwnedAetherBridgeOriginForCrossing: (playerId: string, x: number, y: number) => DomainTileState | undefined;
  /** Dock crossings: where a crossing from each dock may land (also routes a muster company's sea legs). */
  dockLanding: DockLandingIndex;
  /** The player's live aether bridges: bridge crossings, and a muster company crosses them on foot. */
  activeAetherBridgesForPlayer: (playerId: string) => readonly ActiveAetherBridgeView[];
  crossingBlockedByAetherWall: (x1: number, y1: number, x2: number, y2: number) => boolean;
  resolveMusterSource: (playerId: string, originKey: string, required: number, preferred?: string) => MusterSourceResult | undefined;
  requiredMusterForTarget: (target: DomainTileState, attackerId?: string) => number;
  buildLockedCombatResolution: (lock: LockedCombatInput) => LockedCombatResolution | undefined;
  // Fixed-border reach (packages/shared/src/reach/reach.ts): true if (x, y)
  // is inside playerId's resolved reach set. Passed to validation, which
  // deliberately ignores it for both EXPAND and ATTACK (game-domain index).
  isInReach: (playerId: string, x: number, y: number) => boolean;
  // Persistent-border owner at (x, y), if any -- same lookup the Aether
  // Bridge cast handler already uses (runtime-aether-bridge-reach.ts) to
  // tell "rival's border" apart from "neutral ground". Used below to open a
  // narrow EXPAND carve-out onto ground already inside a rival's reach.
  reachBorderOwnerAt: (x: number, y: number) => string | undefined;
  /** This player's settled towns, AFCs and docks, for EXPAND's distance price (expand-manpower-price.ts). */
  expandPriceAnchorsForPlayer: (playerId: string) => ExpandPriceAnchor[];
  /** Releases the origin's frontier component if it is cut off from supply; true means the origin is gone. */
  releaseIfStrandedOrigin: (originKey: string, ownerId: string, commandId: string) => boolean;
  /** Ends all resource supply agreements between attacker and defender; returns how many ended. */
  endSupplyTradesOnAttack: (attackerId: string, defenderId: string) => number;
  /** The attacker's own newcomer protection ends (newcomer-protection-runtime.ts). */
  endNewcomerProtection?: (attackerId: string, commandId: string) => void;
  /** A Planetary Defense company set out from its camp (planetary-defense-camps/camp-march.ts). */
  onCampMarch?: (march: CampMarch) => void;
};

export type FrontierCommandResult = { accepted: boolean; code?: string };

export const handleFrontierCommandImpl = (
  ctx: RuntimeFrontierCommandContext,
  command: CommandEnvelope,
  actionType: FrontierCommandType
): FrontierCommandResult => {
  const actor = ctx.players.get(command.playerId);
  const payload = parseFrontierPayload(command.payloadJson);
  if (!actor || !payload) { ctx.rejectCommand(command, "BAD_COMMAND", "invalid command payload"); return { accepted: false, code: "BAD_COMMAND" }; }
  ctx.applyManpowerRegen(actor);

  const submittedFrom = ctx.tiles.get(simulationTileKey(payload.fromX, payload.fromY));
  // An AFC/relic and its eight footprint tiles are one super tile: aiming at
  // any of them fights over the centre (its owner, defences and lock), while
  // reach/adjacency/crossing geometry stays measured from the tile aimed at.
  const clickedTo = ctx.tiles.get(simulationTileKey(payload.toX, payload.toY));
  const to = clickedTo ? superTileActionTarget(ctx.tiles, clickedTo) : undefined;
  if (!submittedFrom || !clickedTo || !to) { ctx.rejectCommand(command, "UNKNOWN_TILE", "origin or target tile not found"); return { accepted: false, code: "UNKNOWN_TILE" }; }

  // The actor's own flag on an ally's land launches too: when submitted and
  // touching the target it is used as sent, otherwise after their own land.
  // Only by plain adjacency, never across a sea lane or bridge from it.
  const hostForbids = (tile: DomainTileState): boolean => actionType === "ATTACK" && isBlockedByHostTreaty(tile.ownerId ?? "", to.ownerId, ctx.players);
  const submittedAlliedFlag = isAlliedFlagLaunchOrigin(submittedFrom, actor) && isFrontierAdjacent(submittedFrom.x, submittedFrom.y, clickedTo.x, clickedTo.y) && !hostForbids(submittedFrom);
  const keepSubmitted = submittedFrom.ownerId === actor.id || submittedAlliedFlag;
  const adjacentToTarget = keepSubmitted ? [] : ctx.adjacentTileStates(clickedTo.x, clickedTo.y);
  const adjacentOwnedOrigin = adjacentToTarget.find((candidate) => candidate.ownerId === actor.id && candidate.terrain === "LAND") ??
    adjacentToTarget.find((candidate) => isAlliedFlagLaunchOrigin(candidate, actor) && !hostForbids(candidate));
  const dockOrigin = keepSubmitted || adjacentOwnedOrigin
    ? undefined
    : ctx.findOwnedDockOriginForCrossing(actor.id, clickedTo.x, clickedTo.y);
  const from =
    keepSubmitted
      ? submittedFrom
      : adjacentOwnedOrigin ??
        dockOrigin?.tile ??
        ctx.findOwnedAetherBridgeOriginForCrossing(actor.id, clickedTo.x, clickedTo.y) ??
        submittedFrom;
  const originIsAlliedDockCrossing = dockOrigin?.isAlliedDockCrossing === true && from === dockOrigin.tile;
  const originIsAlliedMusterFlag = from.ownerId !== actor.id && isAlliedFlagLaunchOrigin(from, actor) && isFrontierAdjacent(from.x, from.y, clickedTo.x, clickedTo.y);
  if (originIsAlliedMusterFlag && hostForbids(from)) {
    ctx.rejectCommand(command, "HOST_TREATY", "can't attack your host's allies or truce partners from their land");
    return { accepted: false, code: "HOST_TREATY" };
  }

  // Only a tile that is the TARGET of a fight is locked against new attacks
  // (and can't launch any). Being the origin of someone else's fight -- the
  // enemy marched out of it -- does not stop you attacking it back, so the
  // defender can answer while the enemy's own attack is still pending. An
  // ally's tile that is the origin of that ally's own fight still can't be
  // reused as a dock-crossing origin.
  const fromKey = simulationTileKey(from.x, from.y);
  // A super tile under attack is locked as a whole: none of its nine tiles can launch.
  const fromSite = superTileActionTarget(ctx.tiles, from);
  const originLock = ctx.locksByTile.targetLockAt(fromKey) ?? ctx.locksByTile.targetLockAt(simulationTileKey(fromSite.x, fromSite.y)) ?? ctx.locksByTile.originLocksAt(fromKey).find((candidate) => candidate.playerId !== actor.id);
  const targetLock = ctx.locksByTile.targetLockAt(simulationTileKey(to.x, to.y));
  ctx.commandTrace?.({
    phase: "frontier_validate",
    commandId: command.commandId,
    playerId: command.playerId,
    actionType,
    submittedOrigin: { x: payload.fromX, y: payload.fromY },
    resolvedOrigin: { x: from.x, y: from.y },
    target: { x: to.x, y: to.y },
    originLockOwnerId: originLock?.playerId,
    originLockResolvesAt: originLock?.resolvesAt,
    targetLockOwnerId: targetLock?.playerId,
    targetLockResolvesAt: targetLock?.resolvesAt
  });
  // A cut-off frontier tile decays instantly (encirclement), so an action from
  // one releases it and fails. Out-of-reach tiles that are still connected are
  // unaffected and stay valid origins.
  if (
    (actionType === "ATTACK" || actionType === "EXPAND") &&
    from.ownershipState === "FRONTIER" && from.ownerId === actor.id &&
    ctx.releaseIfStrandedOrigin(simulationTileKey(from.x, from.y), actor.id, command.commandId)
  ) {
    ctx.rejectCommand(command, "ORIGIN_CUT_OFF", "origin tile is cut off from supply and cannot launch actions");
    return { accepted: false, code: "ORIGIN_CUT_OFF" };
  }

  const isDockCrossing = isDockCrossingTarget(from, clickedTo.x, clickedTo.y, ctx.dockLanding);
  const isBridgeCrossing = isAetherBridgeCrossingTarget(ctx.activeAetherBridgesForPlayer(actor.id), from.x, from.y, clickedTo.x, clickedTo.y);
  // EXPAND-into-a-rival's-reach carve-out: your border touches theirs right
  // here (origin is inside YOUR reach, target is inside THEIRS, and the two
  // are adjacent by construction below) -- open exactly enough ground to
  // give you a legal ATTACK origin next to them, without granting reach or
  // free colonization anywhere else along their border. Skips barbarians
  // implicitly (they hold no reach anchors, so reachBorderOwnerAt never
  // resolves to a barbarian owner) and allies/truces explicitly.
  const targetReachOwnerId = actionType === "EXPAND" ? ctx.reachBorderOwnerAt(clickedTo.x, clickedTo.y) : undefined;
  const isEnemyBorderContact =
    targetReachOwnerId !== undefined &&
    targetReachOwnerId !== actor.id &&
    !isAlliedOrTruced(actor, targetReachOwnerId) &&
    ctx.isInReach(actor.id, from.x, from.y);
  const expandClaimDurationMs = actionType === "EXPAND" ? frontierClaimDurationMsForCoords(to.x, to.y) : undefined;
  // Barbarians keep the flat base price so their walk/multiply pacing is
  // unchanged. A dock or aether-bridge crossing is priced from where it
  // lands (owner decision 2026-12-05), so the hop itself costs the base price.
  const expandManpowerCost = actionType === "EXPAND" && actor.id !== "barbarian-1"
    ? expandManpowerPriceAt(actor, isDockCrossing || isBridgeCrossing ? [to] : ctx.expandPriceAnchorsForPlayer(actor.id), to.x, to.y)
    : undefined;
  const requiredMuster = actionType === "ATTACK"
    ? ctx.requiredMusterForTarget(to, actor.id)
    : undefined;
  // docs/replenishment-update-plan.md D6: a manual attack's chosen
  // commitment (if any) raises the muster this attack actually needs above
  // the bare floor -- resolveMusterSource must search for a source that can
  // fund the FULL commitment, not just the floor, or a flag holding, say,
  // the floor but not the requested commitment would wrongly resolve as a
  // valid source and then fail validateFrontierCommand's affordability check
  // with a confusing INSUFFICIENT_MUSTER instead of picking a better source.
  const musterNeeded = actionType === "ATTACK" && typeof payload.commitManpower === "number" && Number.isFinite(payload.commitManpower)
    ? Math.max(requiredMuster ?? MUSTER_ATTACK_COST, payload.commitManpower)
    : requiredMuster ?? MUSTER_ATTACK_COST;
  const advancePreferredKey =
    payload.musterSourceX != null && payload.musterSourceY != null
      ? simulationTileKey(payload.musterSourceX, payload.musterSourceY)
      : undefined;
  // Attacks on Planetary Defense (barbarian-1) tiles are ordinary
  // muster-funded attacks since raids were removed, so they search for a
  // nearby flag exactly like any other target. Only barbarian-origin attacks
  // skip muster (cooldown-gated instead).
  const musterSource = actionType === "ATTACK" && actor.id !== "barbarian-1"
    ? ctx.resolveMusterSource(actor.id, simulationTileKey(from.x, from.y), musterNeeded, advancePreferredKey)
    : undefined;
  const validation = validateFrontierCommand({
    now: ctx.now(),
    actor,
    actionType,
    from,
    to,
    originLockedUntil: originLock?.resolvesAt,
    originLockOwnerId: originLock?.playerId,
    targetLockedUntil: targetLock?.resolvesAt,
    targetLockOwnerId: targetLock?.playerId,
    actionGoldCost: actor.id === "barbarian-1" ? 0 : FRONTIER_CLAIM_COST,
    isAdjacent: isFrontierAdjacent(from.x, from.y, clickedTo.x, clickedTo.y),
    isDockCrossing,
    isBridgeCrossing,
    originIsAlliedDockCrossing,
    originIsAlliedMusterFlag,
    crossingBlockedByAetherWall: isDockCrossing ? false : ctx.crossingBlockedByAetherWall(from.x, from.y, clickedTo.x, clickedTo.y),
    defenderIsAlliedOrTruced: Boolean(to.ownerId && isAlliedOrTruced(actor, to.ownerId)),
    expandClaimDurationMs,
    expandManpowerCost,
    originMuster: musterSource?.available ?? (from.muster?.ownerId === actor.id ? from.muster.amount : 0),
    requiredMuster,
    commitManpower: actionType === "ATTACK" ? payload.commitManpower : undefined,
    // A dock or aether-bridge crossing deliberately reaches beyond the
    // player's normal Chebyshev reach border by design (that's the whole
    // point of both -- linking distant landmasses/points with no anchor of
    // your own there yet) -- gating either on isInReach as well would block
    // the very crossings they exist to enable.
    isInReach: isDockCrossing || isBridgeCrossing ? true : ctx.isInReach(actor.id, clickedTo.x, clickedTo.y) || isEnemyBorderContact
  });

  if (!validation.ok) {
    const refusal = attackFundingRefusal(validation, ctx, { playerId: actor.id, from, needed: musterNeeded });
    if (validation.code === "INSUFFICIENT_MUSTER" && actionType === "ATTACK") {
      noteUnfundedAttack(ctx, command, { player: actor, from, targetOwnerId: to.ownerId });
    }
    ctx.commandTrace?.({
      phase: "frontier_reject",
      commandId: command.commandId,
      playerId: command.playerId,
      actionType,
      code: refusal.code,
      message: refusal.message,
      cooldownRemainingMs: "cooldownRemainingMs" in validation ? validation.cooldownRemainingMs : undefined,
      originLockOwnerId: originLock?.playerId,
      originLockResolvesAt: originLock?.resolvesAt,
      targetLockOwnerId: targetLock?.playerId,
      targetLockResolvesAt: targetLock?.resolvesAt
    });
    ctx.rejectCommand(command, refusal.code, refusal.message);
    return { accepted: false, code: refusal.code };
  }

  const resolvedOriginKey = simulationTileKey(validation.origin.x, validation.origin.y);
  const effectiveMusterSourceKey = musterSource?.sourceKey ?? resolvedOriginKey;
  const lockSource = lockSourceFromSessionId(command.sessionId);
  // A muster-funded ATTACK (or, for MARCH, an EXPAND onto a neutral tile en
  // route) dispatched by ADVANCE/MARCH auto-fire has no client-side pre-send
  // gate to wait on the way a manually-clicked attack does
  // (client-muster-transit.ts's armMusterTransit delays *sending* the
  // command in the first place) -- so for these, travel time has to be
  // mechanically real here instead: push the lock's resolution back by the
  // funding flag's distance from the launch tile, same per-tile rate
  // (MUSTER_TRANSIT_MS_PER_TILE) the client already uses. A manual command's
  // resolvesAt is untouched by this -- doubling its delay on top of the
  // client's own pre-send wait would be wrong. Floored at 1 tile so even a
  // flag firing directly (adjacent to the target) still takes a moment,
  // matching the client's own Math.max(1, dist) floor.
  //
  // Measured along the company's real route (muster-transit-delay.ts): over
  // land, and through a dock with a troop-transport crossing where the
  // straight walk would cross water -- before that the company was charged the
  // straight line and was drawn walking over the sea. The march part is
  // capped at MUSTER_TRANSIT_MAX_TILES:
  // ADVANCE's range counts a dock crossing as one hop, and a march's travel
  // time stops growing past that cap however long its route (it is kept
  // separate from the march range so a longer march never locks a front for
  // longer). Uncapped (and non-wrapping), a flag reaching across a dock or
  // the map seam was charged its full straight-line distance -- an AI flag
  // ~120 tiles away locked both tiles for 4+ minutes while the defender saw
  // nothing approaching and couldn't counterattack the locked origin.
  // A crossing adds its own sail time on top, capped at MUSTER_SAIL_MAX_MS.
  //
  // The flag itself -- not whatever intermediate owned tile the BFS launches
  // from -- is always the travel-time origin: MARCH/ADVANCE stamp
  // musterSourceX/Y on every command they submit (ATTACK and, for MARCH,
  // EXPAND alike), so both suffer the same mechanical delay from the same
  // source, matching how a company would actually need to march the whole
  // way from the flag regardless of which tile it launches the final hop
  // from.
  let musterOrigin: { x: number; y: number } | undefined;
  let transitMs = 0;
  if (lockSource === "automation" && payload.musterSourceX != null && payload.musterSourceY != null) {
    musterOrigin = { x: payload.musterSourceX, y: payload.musterSourceY };
    transitMs = musterTransitMs({ tiles: ctx.tiles, dockLanding: ctx.dockLanding, playerId: actor.id, allies: actor.allies, activeAetherBridgesForPlayer: ctx.activeAetherBridgesForPlayer, flag: musterOrigin, launch: validation.origin });
  }
  // Planetary Defense marches every action out of its camp, at the same rate (camp-march.ts).
  const campOrigin = musterOrigin ? undefined : campMarchOrigin(actor.id, ctx.tiles, resolvedOriginKey);
  // The same route goes to the client, so it draws the company exactly where it was timed.
  const campRoute = campOrigin ? musterTransitRoute({ tiles: ctx.tiles, dockLanding: ctx.dockLanding, playerId: actor.id, activeAetherBridgesForPlayer: ctx.activeAetherBridgesForPlayer, flag: campOrigin, launch: validation.origin }) : undefined;
  if (campOrigin && campRoute) {
    musterOrigin = campOrigin;
    transitMs = campRoute.transitMs;
  }
  const transitEndsAt = transitMs > 0 ? ctx.now() + transitMs : undefined;
  // Steam Vanguard's attackResolveSpeedReduceMs shaves time off an ATTACK's
  // resolution lock (15s base, per COMBAT_LOCK_MS) — floored so it can never
  // resolve instantly. Does not apply to EXPAND's own claim timer, but a
  // MARCH-issued EXPAND still gets transitMs added on top of it, same as ATTACK.
  const startedAt = ctx.now();
  const paceFlag = musterOrigin && ctx.tiles.get(simulationTileKey(musterOrigin.x, musterOrigin.y));
  const takenAt = startedAt + armyPaceMs(validation.resolvesAt - startedAt, actor, paceFlag, ctx.tiles.get(simulationTileKey(validation.target.x, validation.target.y)));
  let resolvesAt = actionType === "ATTACK"
    ? Math.max(
        ctx.now() + MIN_ATTACK_RESOLVE_MS,
        takenAt - additiveEffectForPlayer(actor, "attackResolveSpeedReduceMs")
      ) + transitMs
    : takenAt + transitMs;
  if (actionType === "ATTACK" && ctx.relicContext && ctx.tiles.get(resolvedOriginKey)?.dockId && activeRelicTiles(ctx.relicContext, actor.id, "DEEPWATER_ENGINE").length) {
    resolvesAt = ctx.now() + Math.max(MIN_ATTACK_RESOLVE_MS, Math.round((resolvesAt - ctx.now()) * 0.75));
  }
  const baseLock: LockRecord = {
    commandId: command.commandId,
    playerId: command.playerId,
    actionType,
    manpowerCost: validation.manpowerCost,
    originX: validation.origin.x,
    originY: validation.origin.y,
    targetX: validation.target.x,
    targetY: validation.target.y,
    originKey: resolvedOriginKey,
    targetKey: simulationTileKey(validation.target.x, validation.target.y),
    resolvesAt,
    source: lockSource,
    // For ATTACK this is the resolved funding flag (may differ from
    // musterOrigin if remotely funded); EXPAND never reserves muster pool
    // funds, but a MARCH-issued EXPAND is still attributed to its launching
    // flag here so lockSourcedFromMusterTile correctly treats it as that
    // flag's one in-flight command, same as an ATTACK would be.
    ...(actionType === "ATTACK" && actor.id !== "barbarian-1"
      ? { musterSourceKey: effectiveMusterSourceKey }
      : actionType === "EXPAND" && lockSource === "automation" && musterOrigin
        ? { musterSourceKey: simulationTileKey(musterOrigin.x, musterOrigin.y) }
        : {})
  };
  if (baseLock.musterSourceKey && actionType === "ATTACK") {
    const prev = ctx.musterReservedByKey.get(baseLock.musterSourceKey) ?? 0;
    ctx.musterReservedByKey.set(baseLock.musterSourceKey, prev + validation.manpowerCost);
    if (musterSource && baseLock.musterSourceKey !== resolvedOriginKey) {
      ctx.onMusterRemoteAttack?.();
    }
  }
  // EXPAND has no muster reservation (that's an ATTACK-only concept), so its
  // manpower cost is charged directly against the player's wallet here, at
  // lock creation, instead of at resolution (previously up to ~90s later
  // with forest/hills claim-time penalties) -- matching the immediate-
  // deduction-on-queue behavior BUILD/SETTLE already have. `resolveLock`
  // (runtime-lock-resolution.ts) no longer re-charges this cost; every path
  // that removes an EXPAND lock before resolution must refund it instead
  // (cancel-capture, the orphaned-lock sweep, and resolveLock's own
  // stale-lock early return).
  if (actionType === "EXPAND") {
    actor.manpower = Math.max(0, actor.manpower - validation.manpowerCost);
  }
  const combatResolution = actionType === "EXPAND" ? undefined : ctx.buildLockedCombatResolution(baseLock);
  if (combatResolution && ctx.relicContext) consumeBattleRelics(ctx.relicContext, actor.id, ctx.tiles.get(baseLock.targetKey), command.commandId);
  // Shield flags (docs/muster-fronts-proposal.md §4): reserve the matched
  // amount against the shield tile the same way the attacker's own
  // musterSourceKey is reserved above -- otherwise two attacks landing on
  // different tiles within the same shield's radius could each be quoted a
  // full match against the same staged amount before either one actually
  // spends it at resolve time (resolveLock), crediting the same manpower as
  // defense twice. Released in releaseMusterReservation alongside the
  // attacker's own reservation.
  if (combatResolution?.shield) {
    const prevShield = ctx.musterReservedByKey.get(combatResolution.shield.tileKey) ?? 0;
    ctx.musterReservedByKey.set(combatResolution.shield.tileKey, prevShield + combatResolution.shield.matched);
  }
  const resolvedLock: LockRecord = {
    ...baseLock,
    ...(combatResolution ? { combatResolution } : {})
  };
  // A Planetary Defense action remembers its camp, so a win joins that camp
  // even if the origin is lost mid-fight (planetary-defense-camps/camp-rules.ts).
  const originCampId = actor.id.startsWith("barbarian-") ? ctx.tiles.get(resolvedLock.originKey)?.campId : undefined;
  const lock: LockRecord = originCampId ? { ...resolvedLock, campId: originCampId } : resolvedLock;
  ctx.locksByTile.addLock(lock);
  ctx.locksByCommandId.set(lock.commandId, lock);
  if (actionType === "ATTACK") ctx.holdDevelopmentForAttack(lock);
  ctx.commandTrace?.({
    phase: "frontier_accept",
    commandId: command.commandId,
    playerId: command.playerId,
    actionType,
    origin: { x: lock.originX, y: lock.originY },
    target: { x: lock.targetX, y: lock.targetY },
    resolvesAt: lock.resolvesAt
  });
  ctx.emitEvent({
    eventType: "COMMAND_ACCEPTED",
    commandId: command.commandId,
    playerId: command.playerId,
    actionType,
    originX: validation.origin.x,
    originY: validation.origin.y,
    targetX: validation.target.x,
    targetY: validation.target.y,
    resolvesAt,
    ...(combatResolution ? { combatResult: combatResolution.result } : {}),
    ...(transitEndsAt !== undefined && musterOrigin ? { transitEndsAt, musterOriginX: musterOrigin.x, musterOriginY: musterOrigin.y } : {})
  });
  const defenderOwnerId = combatResolution?.result.defenderOwnerId;
  if (actionType === "ATTACK" && defenderOwnerId && defenderOwnerId !== command.playerId) {
    ctx.emitEvent(attackAlertEvent({ command, defenderOwnerId, attackerName: attackAlertDisplayName(command.playerId, actor.name), origin: validation.origin, target: validation.target, resolvesAt, winChance: combatResolution?.result.winChance, transitEndsAt, battle: ctx.players.get(defenderOwnerId)?.isAi === false ? combatResolution?.regimentBattle : undefined }));
  }
  ctx.scheduleLockResolution(lock);
  if (campOrigin && campRoute && transitEndsAt !== undefined) {
    ctx.onCampMarch?.({ commandId: command.commandId, actionType, camp: campOrigin, from: validation.origin, to: validation.target, route: campRoute, transitEndsAt, resolvesAt, serverNow: ctx.now() });
  }
  // Attacking a House (any owned tile, frontier included; manual or muster
  // launched alike) ends every supply trade between the two. Barbarians hold
  // no trades and are exempt. Runs after the lock is scheduled so a failure
  // here can never strand the lock or its muster reservation. Frontier
  // targets have no combat roll, hence the tile-owner fallback.
  const attackedHouseId = defenderOwnerId ?? ctx.tiles.get(lock.targetKey)?.ownerId;
  if (actionType === "ATTACK" && attackedHouseId && attackedHouseId !== command.playerId &&
      !attackedHouseId.startsWith("barbarian-") && !command.playerId.startsWith("barbarian-")) {
    ctx.endSupplyTradesOnAttack(command.playerId, attackedHouseId);
    ctx.endNewcomerProtection?.(command.playerId, `${command.commandId}:newcomer-ends`);
  }
  // EXPAND's manpower cost was just charged up front (above) instead of at
  // resolution -- push the updated wallet now so a human player's HUD
  // reflects it immediately rather than waiting for the next unrelated
  // PLAYER_UPDATE.
  if (actionType === "EXPAND" && !actor.isAi) {
    ctx.emitPlayerStateUpdate({ commandId: command.commandId, playerId: actor.id });
  }
  return { accepted: true };
};
