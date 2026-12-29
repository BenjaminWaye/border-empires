import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { MUSTER_ADVANCE_RANGE_STEPS, MUSTER_MAX_TILES, type RegimentWait } from "@border-empires/shared";
import { additiveEffectForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";
import type { LockRecord } from "../runtime-types.js";
import type { CombatLockTileReader } from "../combat-lock-index/combat-lock-index.js";

/**
 * How many muster flags this player can have active at once (base +
 * tech/domain/wonder bonuses) — the same calc handleSetMusterCommand uses to
 * gate a new flag. Shared here so the accumulation tick can divide a
 * player's manpower cap evenly across their unlocked flag slots instead of
 * letting a single flag draw down the whole cap (see musterFlagCap).
 */
export const playerMusterFlagLimit = (
  actor: Pick<DomainPlayer, "techIds" | "domainIds"> & { wonderMusterExtraFlag?: number }
): number => MUSTER_MAX_TILES + additiveEffectForPlayer(actor, "musterMaxTilesAdd") + (actor.wonderMusterExtraFlag ?? 0);

// Distance threshold beyond which ADVANCE/MARCH search slows to a reduced
// cadence. Must stay BELOW ADVANCE_MAX_RANGE_TILES or the reduced cadence
// becomes unreachable: the only caller compares `best.hops > this`, and
// best.hops is itself capped at ADVANCE_MAX_RANGE_TILES, so a threshold at or
// above the cap silently makes every in-range target fire every tick and turns
// ADVANCE_FAR_COOLDOWN_MS into dead code. Kept at half the cap, preserving the
// original "near fires every tick, far is throttled" split (this was 15 against
// a cap of 60 before the cap dropped to 10).
export const ADVANCE_THROTTLE_DIST = 5;
// How long to wait before re-searching when the front is far away (ms).
export const ADVANCE_FAR_COOLDOWN_MS = 3_000;
// How long to wait before re-searching when nothing attackable was found at all (ms).
export const ADVANCE_EMPTY_COOLDOWN_MS = 10_000;
// Hard range cap for muster auto-fire (both ADVANCE and MARCH), in BFS hops
// through owned territory (a dock link counts as one hop, not the real
// distance it crosses, so a legitimate cross-water flag is never penalized by
// this cap). Once every nearer front is locked/contested, auto-fire would
// otherwise keep walking its BFS outward and eventually strike whatever
// unlocked tile it finds first, however far away — this caps that so a flag
// idles instead of launching a moon-shot attack on the far side of the empire.
//
// This is a *traversal* bound, not just a filter on the chosen candidate: the
// BFS stops enqueuing past it. That distinction is the whole point — as a
// result-only filter (what this was until the 2026-09-10 prod incident) each
// raised flag still walked the player's entire connected territory every tick
// and threw the far results away, which saturated the sim's single shared CPU
// under live load and surfaced to players as "sim unavailable".
//
// 10 matches player expectation: a muster flag is a local front-line order, and
// nobody expects a flag to reach further than ~10 tiles in any direction. Keep
// this small — search cost grows with the *area* covered, so raising it back to
// the old 60 is ~36x the work per flag per tick, not 6x.
export const ADVANCE_MAX_RANGE_TILES = MUSTER_ADVANCE_RANGE_STEPS;

export type MusterAdvanceCooldowns = Map<string, number>; // musterTileKey -> nextSearchAt (ms)

/** Returns each active action funded by a flag once. */
export const locksSourcedFromMusterTile = (
  locksByTile: CombatLockTileReader,
  musterTileKey: string
): LockRecord[] => {
  const locks = new Map<string, LockRecord>();
  for (const lock of locksByTile.values()) {
    if (lock.musterSourceKey === musterTileKey) locks.set(lock.commandId, lock);
  }
  return [...locks.values()];
};

type MusterStatusPatch = {
  inFlight: boolean;
  inFlightCount?: number;
  nextActionAt: number | undefined;
  fightX?: number | undefined;
  fightY?: number | undefined;
  // True when the cooldown being set is because the last search found
  // nothing attackable within ADVANCE_MAX_RANGE_TILES at all — as opposed to
  // a cooldown set because a real (just-distant) target was found. Only
  // meaningful alongside a nextActionAt cooldown; omit/false otherwise.
  noTargetInRange?: boolean | undefined;
  // True when a reachable enemy tile exists within range but this flag can't
  // afford to attack it (including having 0 manpower staged). Mutually
  // exclusive with noTargetInRange — see MusterState's doc comment.
  insufficientManpower?: boolean | undefined;
  // The nearest enemy tile this flag can't hold enough to fight (its cost
  // exceeds the flag's cap and what it holds), which ADVANCE skips past. See
  // MusterState.unfundableTarget.
  unfundableTarget?: UnfundableTarget | undefined;
  // MARCH: the fight (anyone's) holding up the next step toward the target; see MusterState.blockedByFight.
  blockedByFight?: { x: number; y: number } | undefined;
  // MARCH: another House's tile is the only way on; see MusterState.routeBlockedBy.
  routeBlockedBy?: { x: number; y: number; ownerId: string } | undefined;
  // Regiments on: the tile a human flag is saving regiments for; see MusterState.regimentWait.
  regimentWait?: RegimentWait | undefined;
  // ADVANCE only: raise the flag's capLevel (never lowered) so it can stage
  // its scaled effort -- see maybeAdvanceFire. Omitted leaves capLevel as is.
  capLevel?: number | undefined;
};

type MusterStatusSyncDeps<TDelta> = {
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  emitEvent: (event: {
    eventType: "TILE_DELTA_BATCH";
    commandId: string;
    playerId: string;
    tileDeltas: TDelta[];
  }) => void;
  tileDeltaFromState: (tile: DomainTileState) => TDelta;
};

/**
 * Stamps a muster flag's ADVANCE/MARCH auto-fire status (`inFlight`,
 * `nextActionAt`) onto the tile and, if either value actually changed,
 * replaces the tile state and emits a small delta so the client's HUD/tile
 * label can show "Fighting at (x,y)" / "Traveling to (x,y)" / "Planning next
 * move — Ns" instead of only ever "Advancing"/"Holding". A no-op when
 * nothing changed, so this doesn't turn every idle tick into network chatter.
 */
const sameRegimentWait = (a: RegimentWait | undefined, b: RegimentWait | undefined): boolean =>
  a?.x === b?.x && a?.y === b?.y && a?.regiments === b?.regiments && a?.upTo === b?.upTo && a?.defence === b?.defence;

export const syncMusterStatus = <TDelta>(
  deps: MusterStatusSyncDeps<TDelta>,
  tile: DomainTileState,
  originKey: string,
  playerId: string,
  nowMs: number,
  patch: MusterStatusPatch
): void => {
  const muster = tile.muster;
  if (!muster) return;
  // A cooldown or a wait reported while an action still runs doesn't know its tile: keep the one it started on. Without
  // it a marching flag read "Fighting nearby" the whole way over empty land (six-player playtest 2026-12-29).
  const fight = patch.inFlight && patch.fightX === undefined ? muster : patch;
  if (
    (muster.inFlight ?? false) === patch.inFlight &&
    (muster.inFlightCount ?? (muster.inFlight ? 1 : 0)) === (patch.inFlightCount ?? (patch.inFlight ? 1 : 0)) &&
    muster.nextActionAt === patch.nextActionAt &&
    muster.fightX === fight.fightX &&
    muster.fightY === fight.fightY &&
    (muster.noTargetInRange ?? false) === (patch.noTargetInRange ?? false) &&
    (muster.insufficientManpower ?? false) === (patch.insufficientManpower ?? false) &&
    muster.unfundableTarget?.x === patch.unfundableTarget?.x &&
    muster.unfundableTarget?.y === patch.unfundableTarget?.y &&
    muster.unfundableTarget?.required === patch.unfundableTarget?.required &&
    muster.blockedByFight?.x === patch.blockedByFight?.x &&
    muster.blockedByFight?.y === patch.blockedByFight?.y &&
    muster.routeBlockedBy?.x === patch.routeBlockedBy?.x &&
    muster.routeBlockedBy?.y === patch.routeBlockedBy?.y &&
    muster.routeBlockedBy?.ownerId === patch.routeBlockedBy?.ownerId &&
    sameRegimentWait(muster.regimentWait, patch.regimentWait) &&
    (patch.capLevel === undefined || patch.capLevel === muster.capLevel)
  ) {
    return;
  }
  const updatedTile: DomainTileState = {
    ...tile,
    muster: {
      ...muster,
      inFlight: patch.inFlight || undefined,
      inFlightCount: patch.inFlightCount || undefined,
      nextActionAt: patch.nextActionAt,
      fightX: fight.fightX,
      fightY: fight.fightY,
      noTargetInRange: patch.noTargetInRange || undefined,
      insufficientManpower: patch.insufficientManpower || undefined,
      unfundableTarget: patch.unfundableTarget,
      blockedByFight: patch.blockedByFight,
      routeBlockedBy: patch.routeBlockedBy,
      regimentWait: patch.regimentWait,
      ...(patch.capLevel !== undefined ? { capLevel: patch.capLevel } : {})
    }
  };
  deps.replaceTileState(originKey, updatedTile);
  deps.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId: `muster-status:${playerId}:${originKey}:${nowMs}`,
    playerId,
    tileDeltas: [deps.tileDeltaFromState(updatedTile)]
  });
};

export type AdvanceCandidate = {
  from: DomainTileState;
  enemy: DomainTileState;
  hops: number;
  dist: number;
  required: number;
};

/** Fewest BFS hops wins; Chebyshev distance to the flag breaks ties. */
export const isNearerAdvanceCandidate = (a: AdvanceCandidate, b: AdvanceCandidate | undefined): boolean =>
  !b || a.hops < b.hops || (a.hops === b.hops && a.dist < b.dist);

export type UnfundableTarget = { x: number; y: number; required: number };

/**
 * ADVANCE target choice. The flag commits to its nearest enemy tile: if it
 * can't afford it yet it saves up (`best` undefined) rather than spending on a
 * cheaper, farther tile -- otherwise cheap FRONTIER attacks would drain it
 * before it ever reached a SETTLED tile's cost. The flag can only ever hold
 * `flagCap` (musterFlagCap, raised by "Expand Capacity"), so it only waits for
 * a cost up to that. A nearest tile above it is skipped: the flag falls back
 * to the nearest affordable tile and reports the skipped one in `unfundable`
 * so the player can be told to expand the flag. A flag that already holds the
 * full cost just attacks.
 */
export const pickAdvanceTarget = (
  nearest: AdvanceCandidate,
  nearestAffordable: AdvanceCandidate | undefined,
  availableMuster: number,
  flagCap: number
): { best: AdvanceCandidate | undefined; unfundable: UnfundableTarget | undefined } => {
  if (availableMuster >= nearest.required) return { best: nearestAffordable, unfundable: undefined };
  if (nearest.required <= flagCap) return { best: undefined, unfundable: undefined };
  return { best: nearestAffordable, unfundable: { x: nearest.enemy.x, y: nearest.enemy.y, required: nearest.required } };
};

/**
 * Which tiles a flag's ADVANCE/MARCH walk may step through. Normally only the
 * player's own land; a flag raised on an ally's land (muster-allied-ground.ts)
 * also walks through allied land so it can reach the player's own tiles, but
 * attacks and claims still launch only from the player's own tiles.
 */
export const musterWalkFilter = (
  musterTile: DomainTileState,
  playerId: string,
  actor: Pick<DomainPlayer, "allies"> | undefined
): ((tile: DomainTileState) => boolean) => {
  const allies = musterTile.ownerId !== playerId ? actor?.allies : undefined;
  return (tile) => tile.ownerId === playerId || (allies !== undefined && tile.ownerId !== undefined && allies.has(tile.ownerId));
};
