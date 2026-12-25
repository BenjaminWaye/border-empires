import { flatPost, postAboveGround, postFor, type SummitAt } from "./client-garrison-post/post.js";
import { battleChoreographyFor } from "./client-map-3d-popup-marine/popup-marine-choreography.js";
import { dockLandingFor, fitLandingWithin, landingBattleSource } from "./client-dock-landing/client-dock-landing.js";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { Heightfield } from "./client-map-3d-heightfield/client-map-3d-heightfield.js";
import { type BattleOverlayFx, type BattleOverlayRenderEntry, type BattleOverlaySkirmishEntry } from "./client-map-3d-popup-marine/popup-marine-overlay-fx.js";
import { pruneExpiredActiveBattles, squadGearFields } from "./client-battle-overlay/client-battle-overlay.js";
import { pruneExpiredIncomingAttacks, pruneExpiredOutgoingMusterAttacks } from "./client-siege-tracking/client-siege-tracking.js";
import { toroidDelta } from "./client-map-3d-pointer-pick.js";
import type { ClientState } from "./client-state/client-state.js";
import { isPlanetaryDefenseOwnerId, squadColorForOwner } from "./client-planetary-defense-style.js";
import { frontierAttackIsUndefended } from "./client-capture-hold/client-capture-hold.js";
import { insurgentMarchToTileUnderWay } from "./client-insurgent-march/client-insurgent-march.js";
import { buildCaptureHoldGarrisons, defenderGarrisonField, rememberCompletedComebackGarrisons } from "./client-map-3d-capture-hold-garrison.js";

export const TILE_CENTER_OFFSET = 0.5;

// Placeholder passed to playerColorFor for the attacker's own skirmish when
// the target tile's real owner isn't known client-side yet (see below) — any
// string not already in state.playerColors resolves to some deterministic
// fallback color (see resolveOwnerColor), so this never crashes; it's purely
// a stand-in until real tile data arrives and supplies the true owner.
const UNKNOWN_ENEMY_OWNER_ID = "unknown-enemy";

// Drives the battle overlay FX from state.activeBattles — the server-
// resolved combat broadcast (see client-battle-overlay.ts), not the local
// `capture` HUD slot, so any number of concurrent battles anywhere the
// player has vision (their own, an enemy's, or a third party's) render
// independently of this client's own in-flight action. Also renders an
// indefinite skirmish loop for tiles still counting down in
// state.incomingAttacksByTile that don't have a resolved battle yet, so the
// dots are visible for the whole siege window the red-cross overlay covers,
// not just the ~2.3s resolution flourish at the very end.
export function syncBattleOverlayFx(
  state: ClientState,
  keyFor: (x: number, y: number) => string,
  heightfield: Heightfield,
  playerColorFor: (ownerId: string) => string,
  battleOverlayFx: BattleOverlayFx,
  nowMs: number,
  // Scene-space anchor for toroidDelta placement — client-map-3d.ts's sceneOrigin
  // (the last committed terrain rebuild's window), NOT the live camera. This
  // runs every render frame, so it needs the anchor threaded in explicitly or
  // its dots/lines drift off the ground during a pan inside the rebuild pad.
  originX: number,
  originY: number,
  // The battle tiles real siege towers are beaming this frame (see
  // client-map-3d-siege-tower-overlay.ts's update()) — passed through so the
  // pop-up-marine overlay can attribute a "kill shot" to the tower on those
  // tiles' battles. Empty when no tower is boosting any ongoing battle.
  siegeTowerTargets: ReadonlyArray<{ x: number; y: number }> = [],
  // Extra height a marine standing on world tile (x, y) needs to clear
  // opaque ground cover drawn over the terrain there (the farm plot — see
  // FarmlandOverlay.standLiftAt); without it the squad fights hidden inside
  // the crop beds.
  standLiftAt: (x: number, y: number) => number = () => 0,
  summitAt?: SummitAt
): void {
  const standY = (x: number, y: number): number =>
    Math.max(heightfield.elevationAt(x, y), heightfield.cornerYAt(x, y)) + standLiftAt(x, y);
  const { entries, skirmishes, garrisons } = collectBattleRenderEntries(state, keyFor, playerColorFor, standY, originX, originY, nowMs, (x, y) => {
    const post = summitAt?.(x, y);
    return post && postAboveGround(post, standY(x, y), standLiftAt(x, y));
  });
  if (entries.length === 0 && skirmishes.length === 0 && garrisons.length === 0) { battleOverlayFx.clear(); return; }
  battleOverlayFx.tick(nowMs, entries, skirmishes, siegeTowerTargets, garrisons);
}

/** Shared battle selection and clocks for the 3D map and 2D accessibility map. */
export function collectBattleRenderEntries(
  state: ClientState,
  keyFor: (x: number, y: number) => string,
  playerColorFor: (ownerId: string) => string,
  standY: (x: number, y: number) => number,
  originX: number,
  originY: number,
  nowMs: number,
  summitAt?: SummitAt
): { entries: BattleOverlayRenderEntry[]; skirmishes: BattleOverlaySkirmishEntry[]; garrisons: ReturnType<typeof buildCaptureHoldGarrisons> } {
  state.dockLandings?.syncRoutes(state.dockPairs);
  state.dockLandings?.prune(nowMs);
  rememberCompletedComebackGarrisons(state, keyFor, nowMs);
  pruneExpiredActiveBattles(state, nowMs);
  // `nowMs` is performance.now() (page uptime) — the clock every battle/FX
  // timestamp is stamped in. Siege countdowns (`resolvesAt`) are server epoch
  // ms instead, so they must be compared against Date.now(); comparing them to
  // nowMs made `resolvesAt <= nowMs` permanently false (epoch ms vastly
  // outscales uptime ms) and never expired a finished siege.
  const nowEpochMs = Date.now();
  pruneExpiredIncomingAttacks(state, nowEpochMs);
  pruneExpiredOutgoingMusterAttacks(state, nowEpochMs);

  const postFields = (key: string) => {
    const defenderPost = postFor(state.tiles.get(key), state, summitAt);
    return defenderPost ? { defenderPost } : {};
  };
  const entries: BattleOverlayRenderEntry[] = [];
  for (const battle of state.activeBattles.values()) {
    const srcDx = toroidDelta(originX, battle.originX, WORLD_WIDTH);
    const srcDy = toroidDelta(originY, battle.originY, WORLD_HEIGHT);
    const tgtDx = toroidDelta(originX, battle.targetX, WORLD_WIDTH);
    const tgtDy = toroidDelta(originY, battle.targetY, WORLD_HEIGHT);
    const candidate = dockLandingFor(state, battle.originX, battle.originY, battle.targetX, battle.targetY, state.skirmishSeenAt.get(keyFor(battle.targetX, battle.targetY)) ?? battle.startAt);
    // Without the original skirmish start, a rebuilt landing must still end exactly at the clash.
    const aligned = candidate && (state.skirmishSeenAt.has(keyFor(battle.targetX, battle.targetY)) ? candidate : { ...candidate, startAt: battle.clashAt - candidate.approachMs });
    const landing = aligned && (state.dockLandings?.remember(keyFor(battle.targetX, battle.targetY), keyFor(battle.originX, battle.originY), aligned, nowMs, true) ?? aligned);
    entries.push({
      ...(battle.defenderHadPost ? {
        defenderPost: summitAt?.(battle.targetX, battle.targetY) ?? flatPost(battle.targetX, battle.targetY)
      } : {}),
      ...(landing ? { landing } : {}),
      srcWorldX: srcDx + TILE_CENTER_OFFSET,
      srcWorldZ: srcDy + TILE_CENTER_OFFSET,
      tgtWorldX: tgtDx + TILE_CENTER_OFFSET,
      tgtWorldZ: tgtDy + TILE_CENTER_OFFSET,
      srcSurfaceY: standY(battle.originX, battle.originY),
      tgtSurfaceY: standY(battle.targetX, battle.targetY),
      attackerColor: squadColorForOwner(battle.attackerOwnerId, playerColorFor),
      defenderColor: squadColorForOwner(battle.defenderOwnerId, playerColorFor),
      attackerWon: battle.attackerWon,
      startAt: battle.startAt,
      clashAt: battle.clashAt,
      endAt: battle.endAt,
      fromSkirmish: battle.fromSkirmish,
      ...(battle.fallenBeforeResolution ? { fallenBeforeResolution: battle.fallenBeforeResolution } : {}),
      choreography: battleChoreographyFor(battle.targetX * 92821 + battle.targetY),
      ...(battle.choreographyStartAt !== undefined ? { choreographyStartAt: battle.choreographyStartAt } : {}),
      ...(battle.presentation ? { presentation: battle.presentation, skirmishCasualties: battle.skirmishCasualties } : {}),
      // Same formula as the skirmish hashSeed below — keeps dot identity
      // (offset/perp/freq/phase) continuous when a battle picks up from a
      // preceding skirmish on the same tile.
      hashSeed: battle.targetX * 92821 + battle.targetY,
      ...(battle.defenderGarrison ? { defenderGarrison: battle.defenderGarrison } : defenderGarrisonField(state, keyFor, keyFor(battle.targetX, battle.targetY), battle.defenderOwnerId, nowEpochMs)),
      ...squadGearFields(state, battle.attackerOwnerId, battle.defenderOwnerId, battle)
    });
  }

  const skirmishes: BattleOverlaySkirmishEntry[] = [];
  const skirmishKeys = new Set<string>();
  const pushSkirmish = (
    key: string,
    srcX: number,
    srcY: number,
    target: { x: number; y: number },
    attackerOwnerId: string,
    defenderOwnerId: string,
    holdApproachUntilElapsed?: number,
    unopposed = false,
    claimResolvesAt?: number
  ): void => {
    if (skirmishKeys.has(key)) return;
    skirmishKeys.add(key);
    // Also read by registerActiveBattleFromTileDelta (client-battle-overlay
    // .ts) once the resolution broadcast lands, so a resolved battle can
    // continue this exact approach trajectory instead of restarting it or
    // jumping straight to the clash oscillation.
    let startAt = state.skirmishSeenAt.get(key);
    if (startAt === undefined) {
      startAt = nowMs;
      state.skirmishSeenAt.set(key, startAt);
    }
    const srcDx = toroidDelta(originX, srcX, WORLD_WIDTH);
    const srcDy = toroidDelta(originY, srcY, WORLD_HEIGHT);
    const tgtDx = toroidDelta(originX, target.x, WORLD_WIDTH);
    const tgtDy = toroidDelta(originY, target.y, WORLD_HEIGHT);
    const found = dockLandingFor(state, srcX, srcY, target.x, target.y, startAt);
    // A claim's window, measured from this skirmish's own start, is constant frame to frame.
    const candidate = found && claimResolvesAt !== undefined ? fitLandingWithin(found, claimResolvesAt - nowEpochMs + nowMs - startAt) : found;
    const landing = candidate && (state.dockLandings?.remember(key, keyFor(srcX, srcY), candidate, nowMs, false) ?? candidate);
    skirmishes.push({
      ...postFields(key),
      ...(landing ? { landing } : {}),
      srcWorldX: srcDx + TILE_CENTER_OFFSET,
      srcWorldZ: srcDy + TILE_CENTER_OFFSET,
      tgtWorldX: tgtDx + TILE_CENTER_OFFSET,
      tgtWorldZ: tgtDy + TILE_CENTER_OFFSET,
      srcSurfaceY: standY(srcX, srcY),
      tgtSurfaceY: standY(target.x, target.y),
      attackerColor: squadColorForOwner(attackerOwnerId, playerColorFor),
      defenderColor: squadColorForOwner(defenderOwnerId, playerColorFor),
      startAt,
      hashSeed: target.x * 92821 + target.y,
      choreography: battleChoreographyFor(target.x * 92821 + target.y),
      ...defenderGarrisonField(state, keyFor, key, defenderOwnerId, nowEpochMs),
      ...squadGearFields(state, attackerOwnerId, defenderOwnerId),
      // A long sea voyage holds the firefight back until the marines are ashore.
      ...(unopposed ? { unopposed: true, holdApproachUntilElapsed: Infinity } : holdApproachUntilElapsed !== undefined || landing ? { holdApproachUntilElapsed: Math.max(holdApproachUntilElapsed ?? 0, landing?.approachMs ?? 0) } : {})
    });
  };

  if (state.me) {
    // Defending: ATTACK_ALERT populated incomingAttacksByTile up front.
    for (const [key, incoming] of state.incomingAttacksByTile) {
      if (incoming.resolvesAt <= nowEpochMs) continue;
      if (state.activeBattles.has(key)) continue;
      if (!incoming.attackerId || incoming.fromX === undefined || incoming.fromY === undefined) continue;
      const target = state.tiles.get(key);
      if (!target) continue;
      // Insurgents still walking out of their camp: syncMusterTransitOverlay draws them on the road.
      if (isPlanetaryDefenseOwnerId(incoming.attackerId) && insurgentMarchToTileUnderWay(target.x, target.y, nowEpochMs, (x, y) => state.tiles.get(keyFor(x, y))?.ownerId)) continue;
      // Undefended FRONTIER ground has no combat to show — see
      // runtime-lock-resolution.ts's hasDefendingForce, which no longer
      // emits a combatJson/battle broadcast for these attacks at all. Dock
      // crossings still unload infantry, but never invent defenders or shots.
      // The claim-plate overlay (syncFrontierClaimPlates) carries the "this is
      // becoming mine" visual instead.
      const unopposed = frontierAttackIsUndefended(target, incoming.winChance, nowEpochMs);
      if (unopposed && !dockLandingFor(state, incoming.fromX, incoming.fromY, target.x, target.y, nowMs)) continue;
      // Hold the approach plateau open until the real (mechanical) transit
      // delay ends, instead of the default ~3.4s march animation, so the
      // defender sees "company still approaching" for the actual travel
      // window rather than a premature clash. Computed relative to this
      // skirmish's own startAt so it stays constant frame to frame.
      const startAt = state.skirmishSeenAt.get(key) ?? nowMs;
      const holdApproachUntilElapsed =
        incoming.transitEndsAt !== undefined && incoming.transitEndsAt > nowEpochMs
          ? nowMs - startAt + (incoming.transitEndsAt - nowEpochMs)
          : undefined;
      pushSkirmish(key, incoming.fromX, incoming.fromY, target, incoming.attackerId, state.me, holdApproachUntilElapsed, unopposed);
    }

    // Attacking: the server addresses ATTACK_ALERT to the defender only (see
    // runtime-frontier-command.ts), so this client's own outgoing attack never
    // reaches incomingAttacksByTile — without this it would show no dots at
    // all until the resolution flourish. Drive it off the in-flight action
    // instead. EXPAND is not a fight, so it only shows here when it crosses
    // the sea: the troop carrier still sails over and unloads, unopposed.
    //
    // Deliberately does NOT require state.tiles.get(key) to already know the
    // target's ownerId, unlike the defending branch above. A manual attack is
    // almost always against a tile the player is currently looking at, so
    // that tile is already loaded — but a muster flag in ADVANCE mode fires
    // autonomously against whatever the server's own search finds nearest,
    // which can be a tile this client has never had vision of. Requiring a
    // known owner there silently skipped the skirmish for the entire ~30s
    // countdown, only for it to appear once resolution's tile delta reveals
    // the target and populates activeBattles — reading as "no animation
    // until it resolves". actionType === "ATTACK" already guarantees
    // (server-validated) this targets a real enemy tile, so a placeholder
    // color is a safe stand-in until real tile data upgrades it on a later
    // frame, exactly like a bystander's fog-of-war tinting already does.
    const capture = state.capture;
    if (capture?.actionType === "ATTACK" && capture.origin && capture.resolvesAt > nowEpochMs) {
      const key = keyFor(capture.target.x, capture.target.y);
      // A known FRONTIER target has no defending force — see the defending
      // branch's comment above. An unknown target (fog of war) still falls
      // through to the skirmish approach below, same as before, since the
      // server alone knows whether it's actually undefended.
      const knownTarget = state.tiles.get(key);
      const unopposed = frontierAttackIsUndefended(knownTarget, capture.combatSnapshot?.winChance, nowEpochMs);
      if (!state.activeBattles.has(key) && (!unopposed || dockLandingFor(state, capture.origin.x, capture.origin.y, capture.target.x, capture.target.y, nowMs))) {
        const knownOwnerId = knownTarget?.ownerId;
        const defenderOwnerId = knownOwnerId && knownOwnerId !== state.me ? knownOwnerId : UNKNOWN_ENEMY_OWNER_ID;
        pushSkirmish(key, capture.origin.x, capture.origin.y, capture.target, state.me, defenderOwnerId, undefined, unopposed);
      }
    }
    if (capture?.actionType === "EXPAND" && capture.origin && capture.resolvesAt > nowEpochMs &&
        !state.activeBattles.has(keyFor(capture.target.x, capture.target.y)) &&
        dockLandingFor(state, capture.origin.x, capture.origin.y, capture.target.x, capture.target.y, nowMs)) {
      pushSkirmish(keyFor(capture.target.x, capture.target.y), capture.origin.x, capture.origin.y, capture.target, state.me, UNKNOWN_ENEMY_OWNER_ID, undefined, true, capture.resolvesAt);
    }

    // A muster flag's ADVANCE- or MARCH-mode auto-fire attack: the server
    // dispatches it without this client ever submitting anything, so it never
    // occupies the single-slot `capture` above (see handleMusterAdvanceCombatStart
    // in client-siege-tracking.ts) and needs its own keyed loop here instead.
    // Same reasoning as the manual-attack branch above for not requiring
    // state.tiles.get(key): an auto-fired swing can target a tile this
    // client has never had vision of.
    for (const [key, outgoing] of state.outgoingMusterAttacksByTile) {
      // EXPAND gets no skirmish FX over land: claiming neutral ground isn't a
      // fight, and the transit overlay's arrow simply comes to rest on the
      // tile. Across the sea it still lands from the troop carrier, unopposed.
      if (outgoing.resolvesAt <= nowEpochMs || state.activeBattles.has(key)) continue;
      // While the funding flag's company is still marching (mechanical
      // travel-time delay -- see runtime-frontier-command.ts), the fight
      // hasn't reached the target tile yet: the transit overlay
      // (syncMusterTransitOverlay) shows the march, not this skirmish.
      if (outgoing.transitEndsAt !== undefined && outgoing.transitEndsAt > nowEpochMs) continue;
      // Same FRONTIER exclusion as the manual-attack branch above.
      const knownTarget = state.tiles.get(key);
      const unopposed = outgoing.isExpand || frontierAttackIsUndefended(knownTarget, outgoing.winChance, nowEpochMs);
      if (unopposed && !dockLandingFor(state, outgoing.originX, outgoing.originY, outgoing.targetX, outgoing.targetY, nowMs)) continue;
      const knownOwnerId = knownTarget?.ownerId;
      const defenderOwnerId = knownOwnerId && knownOwnerId !== state.me ? knownOwnerId : UNKNOWN_ENEMY_OWNER_ID;
      pushSkirmish(key, outgoing.originX, outgoing.originY, { x: outgoing.targetX, y: outgoing.targetY }, state.me, defenderOwnerId, undefined, unopposed, outgoing.isExpand ? outgoing.resolvesAt : undefined);
    }
  }

  // Prune stale seenAt entries so a fight that ends and later restarts on the
  // same tile gets a fresh approach instead of reusing an old timestamp.
  // Deliberately NOT scoped to skirmishKeys (this frame's *drawn* skirmishes)
  // alone: pushSkirmish above stops firing for a tile the instant its
  // resolvesAt passes, but the resolution broadcast reliably lands a little
  // later (server tick + network). registerActiveBattleFromTileDelta only
  // reads this for the informational `fromSkirmish` flag now (see its own
  // comment — the resolved battle no longer inherits this timestamp for
  // positioning), so losing it early just means that flag is occasionally
  // wrong, not a restarted animation.
  const stillRelevant = new Set(skirmishKeys);
  for (const key of state.activeBattles.keys()) stillRelevant.add(key);
  if (state.me) {
    for (const key of state.incomingAttacksByTile.keys()) stillRelevant.add(key);
    for (const key of state.outgoingMusterAttacksByTile.keys()) stillRelevant.add(key);
    const capture = state.capture;
    if (capture?.actionType === "ATTACK") stillRelevant.add(keyFor(capture.target.x, capture.target.y));
  }
  for (const key of state.skirmishSeenAt.keys()) {
    if (!stillRelevant.has(key)) state.skirmishSeenAt.delete(key);
  }

  const garrisons = buildCaptureHoldGarrisons(state, keyFor, new Set([...state.activeBattles.keys(), ...skirmishKeys]), playerColorFor, standY, originX, originY, nowMs, nowEpochMs);
  for (const entry of [...entries, ...skirmishes]) {
    const source = landingBattleSource(entry.landing, entry.tgtWorldX, entry.tgtWorldZ, entry.srcWorldX, entry.srcWorldZ);
    entry.srcWorldX = source.x; entry.srcWorldZ = source.z;
  }
  return { entries, skirmishes, garrisons };
}


// syncFrontierClaimPlates moved to client-map-3d-frontier-claim-plates.ts
// (kept this file under the 500-line cap) -- it now also covers ATTACK on
// known-FRONTIER targets (see that file's doc comment) since this branch's
// FRONTIER exclusions above route those into the same "becoming mine" plate
// instead of the skirmish/clash overlay.
