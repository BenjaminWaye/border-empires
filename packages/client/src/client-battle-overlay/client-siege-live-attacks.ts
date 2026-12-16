import type { ClientState } from "../client-state/client-state.js";
import { keyForTile, parseTileKey, wrapTileX, wrapTileY } from "../client-app-runtime-utils.js";
import { triggerSiegeBombardmentForNewBattle } from "./client-siege-bombardment.js";

// Client-visual only. A siege structure used to fire only when the battle's
// resolution broadcast landed (client-tile-delta-batch-handler.ts), and that
// broadcast is skipped for an attack on undefended FRONTIER ground
// (runtime-lock-resolution.ts's hasDefendingForce). So a player attacking
// inside their Siege Tower's range saw the tower sit still for the whole
// countdown, and often never fire at all. These helpers let the structure
// turn and fire the moment the attack is launched instead.

/** A pre-resolution ATTACK this client knows about, keyed by its target tile. */
export type LiveSiegeAttack = {
  readonly key: string;
  /** Stable for the life of one attack, so a later change to its resolvesAt doesn't fire the engine again. */
  readonly id: string;
  readonly attackerOwnerId: string;
  readonly targetX: number;
  readonly targetY: number;
  readonly resolvesAt: number;
};

export type LiveSiegeAttackState = Pick<ClientState, "me" | "capture" | "incomingAttacksByTile" | "outgoingMusterAttacksByTile" | "actionAcceptedAck">;

/**
 * Every ATTACK in flight that this client can see, before it resolves: the
 * player's own manual attack (`capture`, once the server has accepted it, so
 * an attack it rejects never fires anything), their muster flags' auto-fired
 * attacks, and attacks incoming on their own tiles. EXPAND is excluded
 * (claiming neutral land is not a fight), as are attacks whose company is
 * still marching (mechanical transit delay): the fight hasn't reached the
 * tile yet. `nowEpochMs` is the local Date.now(), the same clock the battle
 * overlay (client-map-3d-capture-overlays.ts) compares these deadlines with.
 *
 * A manual attack's resolvesAt changes after dispatch (the optimistic guess,
 * then ACTION_ACCEPTED's, then possibly COMBAT_START's), so its id is its
 * startAt, which both server messages keep.
 */
export const liveSiegeAttacks = (
  state: Partial<LiveSiegeAttackState>,
  keyFor: (x: number, y: number) => string,
  nowEpochMs: number
): LiveSiegeAttack[] => {
  const attacks: LiveSiegeAttack[] = [];
  const me = state.me;
  if (!me) return attacks;
  const capture = state.capture;
  if (capture?.actionType === "ATTACK" && state.actionAcceptedAck && capture.resolvesAt > nowEpochMs) {
    attacks.push({ key: keyFor(capture.target.x, capture.target.y), id: `capture:${capture.startAt}`, attackerOwnerId: me, targetX: capture.target.x, targetY: capture.target.y, resolvesAt: capture.resolvesAt });
  }
  for (const [key, outgoing] of state.outgoingMusterAttacksByTile ?? []) {
    if (outgoing.isExpand || outgoing.resolvesAt <= nowEpochMs) continue;
    if (outgoing.transitEndsAt !== undefined && outgoing.transitEndsAt > nowEpochMs) continue;
    attacks.push({ key, id: `muster:${outgoing.originX},${outgoing.originY}:${outgoing.resolvesAt}`, attackerOwnerId: me, targetX: outgoing.targetX, targetY: outgoing.targetY, resolvesAt: outgoing.resolvesAt });
  }
  for (const [key, incoming] of state.incomingAttacksByTile ?? []) {
    if (!incoming.attackerId || incoming.resolvesAt <= nowEpochMs) continue;
    if (incoming.transitEndsAt !== undefined && incoming.transitEndsAt > nowEpochMs) continue;
    const { x, y } = parseTileKey(key);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    attacks.push({ key, id: `incoming:${incoming.attackerId}:${incoming.resolvesAt}`, attackerOwnerId: incoming.attackerId, targetX: x, targetY: y, resolvesAt: incoming.resolvesAt });
  }
  return attacks;
};

// How long a fired attack is remembered after its countdown ends, so the
// resolution broadcast (server tick + network, normally well under this)
// still finds it and doesn't fire the same structure a second time.
export const SIEGE_LAUNCH_MEMORY_MS = 15_000;

/** An engine that fired at an attack's launch (state.siegeFiredAttacks, by target tile key). */
export type SiegeFiredAttack = { readonly id: string; readonly attackerOwnerId: string; readonly forgetAt: number };

/**
 * Per frame, both renderers (called just before each renderer drains
 * siegeBombardFxQueue): fires the attacker's in-range siege structure once
 * for each live attack (aim override + firing FX, exactly the effect a
 * resolved battle plays) and records it in `state.siegeFiredAttacks`. An
 * attack with no engine in range is not recorded, so an engine that finishes
 * building mid-countdown still fires (now, or at resolution). Undefended
 * FRONTIER targets fire too: the player attacked inside the structure's range
 * and should see it support the attack, even though that capture needs no roll.
 */
export const fireSiegeForLaunchedAttacks = (
  state: LiveSiegeAttackState & Pick<ClientState, "tiles" | "dormantStructures" | "siegeAimOverrides" | "siegeBombardFxQueue" | "siegeFiredAttacks">,
  nowMs: number = performance.now(),
  nowEpochMs: number = Date.now()
): void => {
  const fortDeps = { tiles: state.tiles, keyFor: keyForTile, wrapX: wrapTileX, wrapY: wrapTileY, dormantStructures: state.dormantStructures };
  for (const [key, fired] of state.siegeFiredAttacks) {
    if (fired.forgetAt < nowEpochMs) state.siegeFiredAttacks.delete(key);
  }
  for (const attack of liveSiegeAttacks(state, keyForTile, nowEpochMs)) {
    if (state.siegeFiredAttacks.get(attack.key)?.id === attack.id) continue;
    if (!triggerSiegeBombardmentForNewBattle(state, fortDeps, attack, nowMs)) continue;
    state.siegeFiredAttacks.set(attack.key, { id: attack.id, attackerOwnerId: attack.attackerOwnerId, forgetAt: attack.resolvesAt + SIEGE_LAUNCH_MEMORY_MS });
  }
};

/**
 * At resolution (client-tile-delta-batch-handler.ts): true when the same
 * attacker's engine already fired at this attack's launch, so it shouldn't
 * fire again. Consumes the record, so a later battle on the tile (a rival's
 * recapture, a second attack) still gets its own shot.
 */
export const siegeAlreadyFiredAtLaunch = (
  state: Pick<ClientState, "siegeFiredAttacks">,
  targetKey: string,
  attackerOwnerId: string
): boolean => {
  const fired = state.siegeFiredAttacks.get(targetKey);
  if (!fired || fired.attackerOwnerId !== attackerOwnerId) return false;
  state.siegeFiredAttacks.delete(targetKey);
  return true;
};
