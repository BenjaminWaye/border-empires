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
  readonly attackerOwnerId: string;
  readonly targetX: number;
  readonly targetY: number;
  readonly resolvesAt: number;
};

export type LiveSiegeAttackState = Pick<ClientState, "me" | "capture" | "incomingAttacksByTile" | "outgoingMusterAttacksByTile">;

/**
 * Every ATTACK in flight that this client can see, before it resolves: the
 * player's own manual attack (`capture`), their muster flags' auto-fired
 * attacks, and attacks incoming on their own tiles. EXPAND is excluded
 * (claiming neutral land is not a fight), as are attacks whose company is
 * still marching (mechanical transit delay): the fight hasn't reached the
 * tile yet. `nowEpochMs` is Date.now() plus the server clock offset.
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
  if (capture?.actionType === "ATTACK" && capture.resolvesAt > nowEpochMs) {
    attacks.push({ key: keyFor(capture.target.x, capture.target.y), attackerOwnerId: me, targetX: capture.target.x, targetY: capture.target.y, resolvesAt: capture.resolvesAt });
  }
  for (const [key, outgoing] of state.outgoingMusterAttacksByTile ?? []) {
    if (outgoing.isExpand || outgoing.resolvesAt <= nowEpochMs) continue;
    if (outgoing.transitEndsAt !== undefined && outgoing.transitEndsAt > nowEpochMs) continue;
    attacks.push({ key, attackerOwnerId: me, targetX: outgoing.targetX, targetY: outgoing.targetY, resolvesAt: outgoing.resolvesAt });
  }
  for (const [key, incoming] of state.incomingAttacksByTile ?? []) {
    if (!incoming.attackerId || incoming.resolvesAt <= nowEpochMs) continue;
    if (incoming.transitEndsAt !== undefined && incoming.transitEndsAt > nowEpochMs) continue;
    const { x, y } = parseTileKey(key);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    attacks.push({ key, attackerOwnerId: incoming.attackerId, targetX: x, targetY: y, resolvesAt: incoming.resolvesAt });
  }
  return attacks;
};

// How long a fired attack is remembered after its countdown ends, so the
// resolution broadcast (server tick + network, normally well under this)
// still finds it and doesn't fire the same structure a second time.
export const SIEGE_LAUNCH_MEMORY_MS = 15_000;

/**
 * Per frame, both renderers (called just before each renderer drains
 * siegeBombardFxQueue): fires the attacker's in-range siege structure
 * once for each newly seen live attack (aim override + firing FX, exactly the
 * effect a resolved battle plays), and remembers which attacks it fired for in
 * `state.siegeFiredAttacks` (target key -> resolvesAt). Undefended FRONTIER
 * targets fire too: the player attacked inside the structure's range and
 * should see it support the attack, even though that capture needs no roll.
 */
export const fireSiegeForLaunchedAttacks = (
  state: LiveSiegeAttackState & Pick<ClientState, "tiles" | "siegeAimOverrides" | "siegeBombardFxQueue" | "siegeFiredAttacks">,
  nowMs: number = performance.now(),
  nowEpochMs: number = Date.now()
): void => {
  const fortDeps = { tiles: state.tiles, keyFor: keyForTile, wrapX: wrapTileX, wrapY: wrapTileY };
  for (const [key, resolvesAt] of state.siegeFiredAttacks) {
    if (resolvesAt + SIEGE_LAUNCH_MEMORY_MS < nowEpochMs) state.siegeFiredAttacks.delete(key);
  }
  for (const attack of liveSiegeAttacks(state, keyForTile, nowEpochMs)) {
    if (state.siegeFiredAttacks.get(attack.key) === attack.resolvesAt) continue;
    state.siegeFiredAttacks.set(attack.key, attack.resolvesAt);
    triggerSiegeBombardmentForNewBattle(state, fortDeps, attack, nowMs);
  }
};
