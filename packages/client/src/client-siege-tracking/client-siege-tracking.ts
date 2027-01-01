import { battlePlace } from "../client-battle-banner/client-battle-place.js";
import { noteFightOdds, noteFightStart } from "../client-battle-banner/client-battle-banner.js";
import type { ClientState } from "../client-state/client-state.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import type { CaptureCombatSnapshot } from "../client-types.js";
import { trackMarchStrikeStart } from "../client-march-summary/client-march-strike-flags.js";

type SiegeState = Pick<ClientState, "incomingAttacksByTile">;
type IncomingAttack = NonNullable<ReturnType<ClientState["incomingAttacksByTile"]["get"]>>;
type OutgoingMusterAttackState = Pick<ClientState, "outgoingMusterAttacksByTile">;

/** Shape of the fields a tile delta can carry that end a siege. Structural so
 * both the gateway-sync path (GatewayTileUpdate) and client-network's raw
 * TILE_DELTA updates can be passed straight in. */
export type SiegeEndingTileUpdate = {
  ownerId?: string | null;
  ownershipState?: "FRONTIER" | "SETTLED" | "BARBARIAN" | null;
  combatJson?: string;
};

type KnownTile = { ownerId?: string | undefined; ownershipState?: "FRONTIER" | "SETTLED" | "BARBARIAN" | undefined };

/** Grace period before a siege whose resolution broadcast never arrived is
 * dropped. Generous on purpose: the resolution delta legitimately lands a
 * little after resolvesAt (server tick granularity + network), and evicting
 * early would cut the dots off right before the pre-resolution clash hands
 * over to the resolved-battle animation. */
export const EXPIRED_SIEGE_GRACE_MS = 10_000;

/** Ends a tracked siege in `incomingAttacksByTile` only when this delta is the
 * combat actually resolving — NOT merely because some delta happened to touch
 * the besieged tile.
 *
 * A tile under attack stays the defender's own territory for the whole ~15s
 * COMBAT_LOCK_MS countdown and keeps receiving ordinary periodic deltas the
 * entire time (yield refresh, population growth, muster/maintenance ticks, …).
 * Both delta paths used to delete unconditionally, so the entry was almost
 * always wiped seconds after ATTACK_ALERT created it — taking the
 * pre-resolution skirmish dots and the red under-attack cross with it, and
 * leaving only the ~2.3s resolution flourish (driven separately, off
 * state.activeBattles) actually visible.
 *
 * The two real end conditions are: the server's combat broadcast rides this
 * delta (`combatJson`, present on both the attacker-won and attacker-lost
 * shapes — see runtime-lock-resolution.ts), or the tile genuinely changed
 * hands, which makes any siege we were tracking stale. Ownership is compared
 * against the tile we already have rather than merely checked for presence,
 * since a full tile delta restates the current owner on every routine tick. */
export const clearResolvedIncomingAttack = (
  state: SiegeState,
  tileKey: string,
  update: SiegeEndingTileUpdate,
  existing: KnownTile | undefined
): void => {
  if (!state.incomingAttacksByTile.has(tileKey)) return;
  const ownershipChanged =
    ("ownerId" in update && (update.ownerId ?? undefined) !== existing?.ownerId) ||
    ("ownershipState" in update && (update.ownershipState ?? undefined) !== existing?.ownershipState);
  if (update.combatJson !== undefined || ownershipChanged) state.incomingAttacksByTile.delete(tileKey);
};

/** Ages out sieges that never produced a resolution broadcast at all (attacker
 * eliminated, command dropped). Without this they would linger forever now
 * that unrelated deltas no longer evict them. */
export const pruneExpiredIncomingAttacks = (state: SiegeState, nowEpochMs: number): void => {
  for (const [key, incoming] of state.incomingAttacksByTile) {
    if (nowEpochMs >= incoming.resolvesAt + EXPIRED_SIEGE_GRACE_MS) state.incomingAttacksByTile.delete(key);
  }
};

/** The 2D map's per-tile under-attack lookup: returns the siege while it should
 * still be drawn, and evicts it once past the grace window (the side effect the
 * call sites previously did inline).
 *
 * Evicting exactly at `resolvesAt` — which is what those call sites used to do
 * — is what the grace window exists to prevent: the resolution broadcast always
 * lands a little after `resolvesAt`, and syncBattleOverlayFx (see
 * client-map-3d-capture-overlays.ts) keeps a tile's skirmishSeenAt entry alive
 * for as long as this map still references it, specifically so
 * registerActiveBattleFromTileDelta can still find that timestamp and continue
 * the in-progress clash instead of restarting the approach. Dropping it a beat
 * early makes the resolved battle replay its approach and read as two disjoint
 * fights. */
export const drawableIncomingAttack = (state: SiegeState, tileKey: string, nowEpochMs: number): IncomingAttack | undefined => {
  const incoming = state.incomingAttacksByTile.get(tileKey);
  if (!incoming) return undefined;
  if (nowEpochMs >= incoming.resolvesAt + EXPIRED_SIEGE_GRACE_MS) state.incomingAttacksByTile.delete(tileKey);
  return incoming.resolvesAt > nowEpochMs ? incoming : undefined;
};

/** Ages out an outgoing muster-advance attack whose resolution broadcast
 * never arrived (target lost/AI eliminated). Mirrors pruneExpiredIncomingAttacks. */
export const pruneExpiredOutgoingMusterAttacks = (state: OutgoingMusterAttackState, nowEpochMs: number): void => {
  for (const [key, outgoing] of state.outgoingMusterAttacksByTile) {
    if (nowEpochMs >= outgoing.resolvesAt + EXPIRED_SIEGE_GRACE_MS) state.outgoingMusterAttacksByTile.delete(key);
  }
};

/** Clears both siege-tracking maps for a tile whose combat just resolved
 * (called from applyCombatOutcomeMessage's per-change loop in
 * client-network.ts, for every side of the fight: defender's incoming siege
 * and, if this client was the attacker, its own outgoing muster-advance
 * entry). A tile is never both at once, but clearing unconditionally is
 * cheaper than a second lookup. */
export const clearResolvedCombatTracking = (state: SiegeState & OutgoingMusterAttackState, tileKey: string): void => {
  state.incomingAttacksByTile.delete(tileKey);
  state.outgoingMusterAttacksByTile.delete(tileKey);
};

/** True for a commandId identifying a muster flag's ADVANCE- or MARCH-mode
 * auto-fire attack -- dispatched by the server, never submitted by this
 * client. Shared by every place that needs to special-case these: COMBAT_START
 * tracking below, and client-network.ts's COMBAT_RESULT matchesCurrentFrontierCommand
 * bypass (neither has a `state.actionCurrent` for this fight to match
 * against, so the normal command-identity gate would otherwise drop them
 * whenever the player has an unrelated manual action of their own in
 * flight). ACTION_ACCEPTED is deliberately NOT in that list: its existing
 * requireActionInFlight gate already drops these (correctly -- an
 * auto-fired attack should never bind to this client's actionCurrent).
 * Name kept from when this only covered ADVANCE (see runtime-muster-tick.ts/
 * runtime-muster-march.ts for the matching server-side commandId prefixes). */
export const isMusterAdvanceCommandId = (commandId: unknown): commandId is string =>
  typeof commandId === "string" &&
  (commandId.startsWith("territory-auto:muster-advance:") || commandId.startsWith("territory-auto:muster-march:"));

/** Handles a COMBAT_START whose commandId marks it as a muster flag's
 * ADVANCE- or MARCH-mode auto-fire attack. Returns false for any other
 * COMBAT_START so the caller falls through to the normal (manually-dispatched)
 * handling.
 *
 * Unlike a manual attack, this client never submitted anything for this
 * fight — there is no `state.actionCurrent`/`state.capture` slot for it, so
 * this can't reuse the normal COMBAT_START path (that single slot is
 * reserved for this client's own in-flight action and would otherwise get
 * stomped, or stomp on it, whenever the two coincide). Instead this records
 * the fight in `outgoingMusterAttacksByTile` (keyed by target, so any number
 * of flags can fire concurrently) purely so syncBattleOverlayFx can animate
 * the attacker-side skirmish for it — see client-map-3d-capture-overlays.ts.
 *
 * `msg.result` here is the same early, already-computed prediction a manual
 * attack gets on its own COMBAT_START (see runtime-frontier-command.ts's
 * buildLockedCombatResolution, computed at accept time, not at the real
 * ~15s-later resolvesAt). The manual path deliberately does NOT apply it —
 * it only stashes it in state.pendingCombatReveal and waits for the
 * authoritative COMBAT_RESULT (client-network.ts's COMBAT_START handler).
 * This used to apply it immediately instead, which flipped the tile's
 * ownerId in state.tiles (and deleted the just-created
 * outgoingMusterAttacksByTile entry via clearResolvedCombatTracking) right
 * here at COMBAT_START — within the same synchronous call, before a single
 * frame could render the siege-lock overlay — so the tile appeared to
 * switch hands the instant the lock *started*, and the combat-lock
 * animation, when it showed at all, only ever appeared after the flip had
 * already happened. Dropping the immediate apply lets COMBAT_RESULT (which
 * already applies for these commandIds — see isMusterAdvanceCommandId's use
 * in client-network.ts's COMBAT_RESULT handler) flip ownership at the real
 * resolution instead, exactly like a manual attack. */
export const handleMusterAdvanceCombatStart = (
  state: OutgoingMusterAttackState & Partial<Pick<ClientState, "tiles">>,
  keyFor: (x: number, y: number) => string,
  msg: Record<string, unknown>
): boolean => {
  if (!isMusterAdvanceCommandId(msg.commandId)) return false;
  trackMarchStrikeStart(state, msg);
  const target = msg.target as { x: number; y: number } | undefined;
  const origin = msg.origin as { x: number; y: number } | undefined;
  const resolvesAt = msg.resolvesAt;
  const transitEndsAt = msg.transitEndsAt;
  const musterOrigin = msg.musterOrigin as { x: number; y: number } | undefined;
  const lockedWinChance = (msg.result as { winChance?: unknown } | undefined)?.winChance;
  if (target && origin && typeof resolvesAt === "number") {
    const odds = typeof lockedWinChance === "number" ? lockedWinChance : undefined;
    noteFightOdds(target, odds, resolvesAt);
    const ground = state.tiles?.get(keyFor(target.x, target.y));
    if (ground?.ownerId && ground.ownershipState === "SETTLED" && flagsFillFromRegimentsOnly()) noteFightStart({ ...target, place: battlePlace(ground), odds, startsAt: typeof transitEndsAt === "number" ? transitEndsAt : undefined, endsAt: resolvesAt });
    state.outgoingMusterAttacksByTile.set(keyFor(target.x, target.y), {
      originX: origin.x, originY: origin.y, targetX: target.x, targetY: target.y, resolvesAt,
      // The server rolls the fight when it accepts the attack; this is the exact odds it used.
      ...(typeof lockedWinChance === "number" ? { winChance: lockedWinChance } : {}),
      ...(typeof transitEndsAt === "number" && musterOrigin
        ? { transitEndsAt, musterOriginX: musterOrigin.x, musterOriginY: musterOrigin.y }
        : {})
    });
  }
  return true;
};

/** Handles an ACTION_ACCEPTED whose commandId marks it as a muster flag's
 * MARCH-mode auto-fire EXPAND (fighting through neutral ground toward the
 * march target — see maybeMarchFire's neutral-tile fallback). The gateway
 * only emits COMBAT_START for non-EXPAND actions, so handleMusterAdvanceCombatStart
 * above never sees these; ACTION_ACCEPTED is the only broadcast this fires,
 * and it carries the same transitEndsAt/musterOrigin the ATTACK path uses.
 * Without this, ACTION_ACCEPTED for an auto-fired EXPAND (no
 * state.actionCurrent for this client to match it against) hits the normal
 * requireActionInFlight gate and is silently dropped -- so a MARCH flag
 * clawing through neutral land toward its target never got a travel
 * animation at all, even though the server was making real progress every
 * tick. Returns false for any other ACTION_ACCEPTED so the caller falls
 * through to the normal (manually-dispatched) handling. */
export const handleMusterAdvanceExpandAccepted = (
  state: OutgoingMusterAttackState & Partial<Pick<ClientState, "tiles">>,
  keyFor: (x: number, y: number) => string,
  msg: Record<string, unknown>
): boolean => {
  if (msg.actionType !== "EXPAND" || !isMusterAdvanceCommandId(msg.commandId)) return false;
  trackMarchStrikeStart(state, msg);
  const target = msg.target as { x: number; y: number } | undefined;
  const origin = msg.origin as { x: number; y: number } | undefined;
  const resolvesAt = msg.resolvesAt;
  const transitEndsAt = msg.transitEndsAt;
  const musterOrigin = msg.musterOrigin as { x: number; y: number } | undefined;
  if (target && origin && typeof resolvesAt === "number") {
    state.outgoingMusterAttacksByTile.set(keyFor(target.x, target.y), {
      originX: origin.x, originY: origin.y, targetX: target.x, targetY: target.y, resolvesAt, isExpand: true,
      ...(typeof transitEndsAt === "number" && musterOrigin
        ? { transitEndsAt, musterOriginX: musterOrigin.x, musterOriginY: musterOrigin.y }
        : {})
    });
  }
  return true;
};

/** Picks the payload COMBAT_RESULT should actually apply. A "commit-only"
 * result (no manpowerDelta/pillagedGold/etc — the common shape for a plain
 * frontier-tile capture) used to unconditionally reuse
 * `state.pendingCombatReveal.result`, a SINGLE-SLOT prediction meant for this
 * client's own last manually-dispatched fight. Nothing checked it actually
 * belonged to the tile this COMBAT_RESULT is about, so a stale/unrelated
 * prediction (left over from an earlier action, or from this same muster
 * flag's own earlier failed swing at the same target) could get stamped onto
 * the wrong tile — the attacker-flips-to-defender-then-back-to-attacker bug.
 * Only trust the locked prediction when its targetKey matches; otherwise the
 * incoming message (which always carries the authoritative `changes`) wins. */
export const resolveCombatResultPayload = (
  state: Pick<ClientState, "pendingCombatReveal">,
  keyFor: (x: number, y: number) => string,
  msg: Record<string, unknown>,
  commitOnlyResult: boolean
): Record<string, unknown> => {
  const target = msg.target as { x: number; y: number } | undefined;
  const resultTargetKey = target ? keyFor(target.x, target.y) : "";
  const locked = state.pendingCombatReveal;
  if (commitOnlyResult && locked && locked.targetKey === resultTargetKey && locked.result) return locked.result;
  return msg;
};

/** Builds `state.capture` for an accepted/locked frontier action.
 *
 * `origin`/`actionType` are carried purely so the 3D battle overlay can
 * animate this client's OWN outgoing attack for its whole countdown: the
 * server addresses ATTACK_ALERT (which populates incomingAttacksByTile) to the
 * defender only, so without them the attacker has nothing describing the
 * in-flight fight until the resolution broadcast lands. See
 * client-map-3d-capture-overlays.ts. */
export const buildCaptureState = (input: {
  startAt: number;
  resolvesAt: number;
  target: { x: number; y: number };
  origin?: unknown;
  actionType?: unknown;
  silent?: boolean;
  fromMusterAdvance?: boolean;
  combatSnapshot?: CaptureCombatSnapshot | undefined;
}): NonNullable<ClientState["capture"]> => {
  const origin = input.origin as { x: number; y: number } | undefined;
  const actionType = input.actionType === "EXPAND" || input.actionType === "ATTACK" ? input.actionType : undefined;
  noteFightOdds(input.target, input.combatSnapshot?.winChance, input.resolvesAt);
  return {
    startAt: input.startAt,
    resolvesAt: input.resolvesAt,
    target: input.target,
    ...(origin && typeof origin.x === "number" && typeof origin.y === "number" ? { origin: { x: origin.x, y: origin.y } } : {}),
    ...(actionType ? { actionType } : {}),
    ...(input.silent ? { silent: true } : {}),
    ...(input.fromMusterAdvance ? { fromMusterAdvance: true } as const : {}),
    ...(input.combatSnapshot ? { combatSnapshot: input.combatSnapshot } : {})
  };
};

/** Exact odds for the attacker's own battle card, read from the server's locked
 * combat result in COMBAT_START. The server rolls the fight when it accepts the
 * attack, so this beats the dispatch-time preview snapshot; falls back to
 * `existing` when the message carries no usable result. */
export const combatSnapshotFromLockedResult = (
  result: unknown,
  existing: CaptureCombatSnapshot | undefined
): CaptureCombatSnapshot | undefined => {
  const locked = result as { attackType?: unknown; winChance?: unknown; atkEff?: unknown; defEff?: unknown; defenderOwnerId?: unknown } | undefined;
  if (!locked || locked.attackType !== "ATTACK" || typeof locked.winChance !== "number" || typeof locked.defenderOwnerId !== "string") return existing;
  return {
    winChance: locked.winChance,
    attackerEffective: typeof locked.atkEff === "number" ? locked.atkEff : existing?.attackerEffective ?? 0,
    defenderEffective: typeof locked.defEff === "number" ? locked.defEff : existing?.defenderEffective ?? 0,
    defenderOwnerId: locked.defenderOwnerId,
    // The launch-time modifiers only describe this fight while the defender is the one the preview saw.
    ...(existing?.breakdown && existing.defenderOwnerId === locked.defenderOwnerId ? { breakdown: existing.breakdown } : {})
  };
};
