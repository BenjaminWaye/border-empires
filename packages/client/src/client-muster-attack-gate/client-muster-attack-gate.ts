import { bindLaunchFlagOrders } from "../client-launch-attack-effort/client-launch-flag-orders.js";
import { promptFlagOrders } from "../client-muster-orders/client-flag-orders-prompt-open.js";
import { flagSavesForStrike, WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { ownFlagCap } from "../client-regiments/client-regiments-flag-note.js";
import { requiredMusterWithCommit } from "../client-attack-commit/client-attack-commit.js";
import { MUSTER_FLAG_REQUEST_TIMEOUT_MS } from "../client-constants.js";
import { chebyshevDistanceClient } from "../client-tile-action-support/client-tile-action-support.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { isDockLandingTargetFrom } from "../client-dock-landing-ground/client-dock-landing-ground.js";
import { musterAvailableAt } from "../client-muster-transit/client-muster-transit.js";
import { ownTileSiegeAt } from "../client-muster-siege/client-muster-siege.js";
import { takeMusterFlagPlan } from "../client-muster-flag-plan/client-muster-flag-plan.js";

/** Launch orders for an attack that raises no flag here (client-launch-flag-orders.ts). */
const NO_RAISE = { raisingNew: false, joinsRaise: false };

// Sea crossings between a player's dock and a dock-linked target have no
// meaningful grid distance (the two docks can be anywhere on the map), so a
// ready muster flag staged on a dock tile that is dock-linked to the target
// is scored as a short fixed hop instead of raw Chebyshev distance. Without
// this, the MUSTER_AUTO_FLAG_THRESHOLD_TILES range check in processActionQueue
// never passes for a dock-connected target, and a fully mustered attack
// across a dock link never fires (it just re-parks forever).
const DOCK_CROSSING_MUSTER_TRANSIT_TILES = 1;

// Mirrors resolveMusterSource's hardcoded search radius in
// apps/simulation/src/runtime-muster-source.ts — the server already funds an
// ATTACK from any owned flag within this distance of the firing tile,
// regardless of which flag is physically adjacent to the target (ADVANCE
// already relies on exactly this: it fires from whichever connected owned
// tile borders the enemy, funded remotely by the flag). Keep in sync with
// that file if its radius ever changes — there's no shared constant for it.
export const MUSTER_REMOTE_FUNDING_RADIUS_TILES = 10;

/** The nearer flag pays, but one saving for its own march only when no other can (resolveMusterSource ranks the same). */
const flagPaysBefore = (tile: Tile, dist: number, best: Tile | undefined, bestDist: number): boolean => {
  if (!best) return true;
  const saves = flagSavesForStrike(tile.muster);
  return saves === flagSavesForStrike(best.muster) ? dist < bestDist : !saves;
};

const isAdjacentWrapped = (ax: number, ay: number, bx: number, by: number): boolean => {
  const dx = Math.min(Math.abs(ax - bx), WORLD_WIDTH - Math.abs(ax - bx));
  const dy = Math.min(Math.abs(ay - by), WORLD_HEIGHT - Math.abs(ay - by));
  return dx <= 1 && dy <= 1 && (dx !== 0 || dy !== 0);
};

// True when (originX, originY) is a dock tile whose paired/connected sea
// route can land on (targetX, targetY): the linked dock or a beach beside it
// (the server's beach-landing rule, client-dock-landing-ground.ts).
export const isDockCrossingBetween = (
  state: Pick<ClientState, "dockPairs" | "tiles">,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number
): boolean => isDockLandingTargetFrom(state, originX, originY, targetX, targetY);

// Find the muster tile owned by the player closest to (targetX, targetY)
// that has at least requiredMusterWithCommit(target) staged — the real
// per-target requirement (garrisoned forts need more than the flat base
// cost, and a chosen Extra/Double effort more still), not just the flat
// base cost itself. No distance cap — any owned flag qualifies. A flag on a
// dock tile that is dock-linked to the target (a sea crossing) is scored as a short fixed hop rather than raw grid
// distance, since a dock crossing has no meaningful tile distance.
export const findClosestMuster = (
  state: ClientState,
  targetX: number,
  targetY: number
): { tile: Tile; dist: number } | undefined => {
  const target = state.tiles.get(`${targetX},${targetY}`);
  const required = requiredMusterWithCommit(state, target);
  let bestTile: Tile | undefined;
  let bestDist = Infinity;
  for (const tile of state.tiles.values()) {
    if (!tile.muster || tile.muster.ownerId !== state.me) continue;
    // A flag can fund several attacks at once, but only from what its
    // earlier, still-unresolved attacks haven't already reserved.
    if (musterAvailableAt(state, tile, required) < required) continue;
    const rawDist = chebyshevDistanceClient(tile.x, tile.y, targetX, targetY);
    const dist = isDockCrossingBetween(state, tile.x, tile.y, targetX, targetY)
      ? Math.min(rawDist, DOCK_CROSSING_MUSTER_TRANSIT_TILES)
      : rawDist;
    if (flagPaysBefore(tile, dist, bestTile, bestDist)) {
      bestDist = dist;
      bestTile = tile;
    }
  }
  return bestTile ? { tile: bestTile, dist: bestDist } : undefined;
};

// Owned muster flag that could actually fund an attack on (targetX, targetY)
// launched from (originX, originY) once it fills up, regardless of whether
// it has enough manpower staged yet. Used only as a MUSTER_LIMIT fallback
// (processPendingMusterAttacks via dropStuckPendingMusterAttack): when the
// server refuses to create a brand-new flag because the player is already at
// their cap, this looks for an existing flag the pending attack can reroute
// onto instead of being dropped. A candidate qualifies either by sitting
// adjacent/dock-linked to the target itself, or — mirroring the server's own
// resolveMusterSource (apps/simulation/src/runtime-muster-source.ts) and the
// same remote-funding radius ADVANCE auto-fire and a normal manual attack
// both already rely on — by sitting within MUSTER_REMOTE_FUNDING_RADIUS_TILES
// of the firing tile (originX, originY), since the server funds an ATTACK
// from any owned flag that close without requiring the flag itself to border
// the enemy. A flag satisfying neither would just re-park forever until the
// 5-minute hard timeout, instead of actually being usable. A flag already
// funding other attacks still qualifies: the parked attack waits for it to
// refill past those reservations (see musterAvailableAt).
export const findClosestOwnedMusterTile = (
  state: Pick<ClientState, "tiles" | "me" | "musterTransitByCommand" | "dockPairs">,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number
): { tile: Tile; dist: number } | undefined => {
  let bestTile: Tile | undefined;
  let bestDist = Infinity;
  for (const tile of state.tiles.values()) {
    if (!tile.muster || tile.muster.ownerId !== state.me) continue;
    const touchesTarget = isAdjacentWrapped(tile.x, tile.y, targetX, targetY) || isDockCrossingBetween(state, tile.x, tile.y, targetX, targetY);
    const fundsOrigin = chebyshevDistanceClient(tile.x, tile.y, originX, originY) <= MUSTER_REMOTE_FUNDING_RADIUS_TILES;
    if (!touchesTarget && !fundsOrigin) continue;
    const dist = chebyshevDistanceClient(tile.x, tile.y, targetX, targetY);
    if (flagPaysBefore(tile, dist, bestTile, bestDist)) {
      bestDist = dist;
      bestTile = tile;
    }
  }
  return bestTile ? { tile: bestTile, dist: bestDist } : undefined;
};

// Find some owned flag with enough unreserved manpower within the server's
// remote-funding radius of (originX, originY) — the tile an attack would
// actually fire from. When found, the client doesn't need the firing tile to
// itself host a flag: sending ATTACK from originX/originY is enough, and the
// server auto-funds it from that nearby flag (same as ADVANCE). This is what
// lets a manual attack use a flag that's close but not literally adjacent to
// the target, instead of parking behind (and potentially auto-creating) a
// brand new flag it doesn't need. Returns the nearest such flag (and its
// distance from originX/originY) rather than just a boolean so callers can
// arm a real transit/march against it instead of firing instantly.
export const findFundedMusterWithinRange = (
  state: Pick<ClientState, "tiles" | "me" | "musterTransitByCommand">,
  originX: number,
  originY: number,
  required: number
): { tile: Tile; dist: number } | undefined => {
  let bestTile: Tile | undefined;
  let bestDist = Infinity;
  for (const tile of state.tiles.values()) {
    if (!tile.muster || tile.muster.ownerId !== state.me) continue;
    if (musterAvailableAt(state, tile, required) < required) continue;
    const dist = chebyshevDistanceClient(tile.x, tile.y, originX, originY);
    if (dist <= MUSTER_REMOTE_FUNDING_RADIUS_TILES && flagPaysBefore(tile, dist, bestTile, bestDist)) {
      bestDist = dist;
      bestTile = tile;
    }
  }
  return bestTile ? { tile: bestTile, dist: bestDist } : undefined;
};

// True when some owned flag has enough unreserved manpower and sits within
// the server's remote-funding radius of (originX, originY). Thin boolean
// wrapper over findFundedMusterWithinRange for callers that only need the
// yes/no gate, not the flag itself.
export const hasFundedMusterWithinRange = (
  state: Pick<ClientState, "tiles" | "me" | "musterTransitByCommand">,
  originX: number,
  originY: number,
  required: number
): boolean => findFundedMusterWithinRange(state, originX, originY, required) !== undefined;

// True when a parked attack's origin (fromX, fromY) still borders the target
// (or dock-links to it) and some owned ready flag funds it remotely, per the
// server's own resolveMusterSource (apps/simulation/src/runtime-muster-
// source.ts) — it doesn't require the funding flag to itself touch the
// target, same as ADVANCE auto-fire already relies on. Used by
// processPendingMusterAttacks (client-queue-logic.ts) as an alternative to
// closestIsAdjacentOrLinked when deciding whether a parked attack can
// promote. The origin-adjacency re-check guards against ownership having
// shifted since fromX/fromY was first picked.
export const isPendingAttackFundedFromOrigin = (
  state: Pick<ClientState, "tiles" | "me" | "musterTransitByCommand" | "dockPairs">,
  entry: { fromX: number; fromY: number; targetX: number; targetY: number },
  required: number,
  isAdjacent: (ax: number, ay: number, bx: number, by: number) => boolean
): boolean =>
  (isAdjacent(entry.fromX, entry.fromY, entry.targetX, entry.targetY) ||
    isDockCrossingBetween(state, entry.fromX, entry.fromY, entry.targetX, entry.targetY)) &&
  hasFundedMusterWithinRange(state, entry.fromX, entry.fromY, required);

// The planned spot for an attack on `to`, when it is still the player's own
// unbesieged land within funding range of the firing tile. Read once (and removed), so a
// later attack on the same tile can't inherit it.
const plannedFlagTile = (state: ClientState, to: Tile, from: Tile): Tile | undefined => {
  const spot = takeMusterFlagPlan(state, to.x, to.y);
  if (!spot) return undefined;
  const tile = state.tiles.get(`${spot.x},${spot.y}`);
  if (!tile || tile.ownerId !== state.me || tile.terrain !== "LAND") return undefined;
  // A besieged flag can't fund an attack (resolveMusterSource), so a spot
  // under attack now would only stall it; fall back to the firing tile.
  if (ownTileSiegeAt(state, tile.x, tile.y, Date.now())) return undefined;
  return chebyshevDistanceClient(tile.x, tile.y, from.x, from.y) <= MUSTER_REMOTE_FUNDING_RADIUS_TILES ? tile : undefined;
};

/** A flag this player has asked for but the server hasn't shown yet, within funding range of `from`. */
const pendingFlagWithinRange = (state: ClientState, pending: ReadonlyMap<string, number>, from: Tile): Tile | undefined => {
  for (const key of pending.keys()) {
    const tile = state.tiles.get(key);
    if (!tile || tile.ownerId !== state.me || tile.terrain !== "LAND") continue;
    if (chebyshevDistanceClient(tile.x, tile.y, from.x, from.y) <= MUSTER_REMOTE_FUNDING_RADIUS_TILES) return tile;
  }
  return undefined;
};

// SET_MUSTER (sent by processActionQueue when auto-creating a flag for a
// parked attack) is fire-and-forget — no ack, no optimistic local state. If
// the server rejects it (e.g. MUSTER_LIMIT: "max 3 muster tiles per player")
// nothing tells the pending entry, and it would otherwise sit forever
// waiting on a flag that will never exist — the "Mustering 0/N" overlay that
// never fills. processActionQueue stamps musterRequestedAt only when it just
// asked for a brand new flag; once that flag still hasn't shown up long
// after the request, the create was almost certainly rejected (most commonly
// MUSTER_LIMIT). Rather than give up outright, first try rerouting the entry
// onto the player's closest *existing* flag (findClosestOwnedMusterTile) —
// same "wait for it to fill/march" handling this entry already gets, just
// against a flag that's actually going to exist. Only drop the entry, with
// pushFeed telling the player, when no existing flag can be found either.
// Extracted from client-queue-logic.ts (which is at the 500-line file cap):
// the "no fully-funded flag nearby" branch of a manual attack on an owned/
// enemy tile. Before spinning up a brand new flag, prefer reusing any owned
// flag already within the server's remote-funding radius (or
// touching the target), even if it isn't staffed up yet -- the same
// candidate dropStuckPendingMusterAttack falls back to on a MUSTER_LIMIT
// rejection, just tried proactively instead of only after a wasted
// create-and-refuse round trip. If no such flag exists and the player is
// already at their muster-flag cap, a SET_MUSTER here would just be
// silently rejected server-side (MUSTER_LIMIT) -- catch that now instead of
// waiting to discover it via dropStuckPendingMusterAttack.
export const parkOrReuseMusterFlagForAttack = (
  state: ClientState,
  target: { from: Tile; to: Tile; closest: { tile: Tile; dist: number } | undefined },
  deps: {
    keyFor: (x: number, y: number) => string;
    pushFeed: (message: string, type?: "combat" | "mission" | "error" | "info" | "alliance" | "tech", severity?: "info" | "success" | "warn" | "error") => void;
    renderHud: () => void;
    sendSetMuster: (x: number, y: number, mode: "HOLD") => void;
    sendGameMessage?: (payload: unknown) => boolean;
  }
): void => {
  const { from, to, closest } = target;
  // Launch orders for a target that parks no new attack here are dropped, never left for a later attack.
  const sendGameMessage = deps.sendGameMessage;
  const ordersDeps = sendGameMessage
    ? { sendGameMessage, pushFeed: deps.pushFeed, promptOrders: (x: number, y: number) => promptFlagOrders(state, x, y, { sendGameMessage, pushFeed: deps.pushFeed, renderHud: deps.renderHud }) }
    : undefined;
  if (state.pendingMusterAttacks.some((entry) => entry.targetX === to.x && entry.targetY === to.y)) return bindLaunchFlagOrders(state, to, undefined, NO_RAISE, ordersDeps);
  const nearbyOwned = findClosestOwnedMusterTile(state, from.x, from.y, to.x, to.y);
  // A spot the player picked in the Launch Attack sheet
  // (docs/launch-attack-flag-placement-plan.md) replaces the firing tile as
  // where a new flag goes -- but a flag that is already near still wins.
  const planned = plannedFlagTile(state, to, from);
  const ourMusterCount = [...state.tiles.values()].filter((tile) => tile.muster?.ownerId === state.me).length;
  const now = Date.now();
  const pendingPlacements = new Map<string, number>();
  for (const entry of state.pendingMusterAttacks) {
    const requestedAt = entry.musterRequestedAt;
    if (requestedAt == null || now - requestedAt > MUSTER_FLAG_REQUEST_TIMEOUT_MS) continue;
    if (state.tiles.get(entry.musterTileKey)?.muster?.ownerId !== state.me) pendingPlacements.set(entry.musterTileKey, requestedAt);
  }
  // A flag already being raised within funding range is reused like a standing one. A region or multi-tile
  // attack queues its targets one after another; only the first raises the flag, so without this the rest
  // found the cap "full" with that flag and were cancelled while the first went ahead (first-15 round 2:
  // "Attack cancelled · Muster flags full (2/2, 1 still being placed)", then the attack ran anyway).
  const placingNear = nearbyOwned ? undefined : pendingFlagWithinRange(state, pendingPlacements, from);
  const placeAt = (nearbyOwned ? undefined : placingNear ?? planned) ?? from;
  const placeKey = deps.keyFor(placeAt.x, placeAt.y);
  const musterTileKey = nearbyOwned ? deps.keyFor(nearbyOwned.tile.x, nearbyOwned.tile.y) : placeKey;
  const pendingAtPlace = pendingPlacements.get(placeKey);
  const needsNewFlag = !nearbyOwned && state.tiles.get(placeKey)?.muster?.ownerId !== state.me && pendingAtPlace === undefined;
  const slotsInUse = ourMusterCount + pendingPlacements.size;
  if (needsNewFlag && slotsInUse >= state.musterFlagLimit) {
    // A flag still being placed takes a slot but isn't on the Tracker yet; name it, or "2/2" reads wrong
    // next to a Tracker showing one flag (Playtest Run 4).
    const placing = pendingPlacements.size > 0 ? `, ${pendingPlacements.size} still being placed` : "";
    deps.pushFeed(
      `Muster flags full (${slotsInUse}/${state.musterFlagLimit}${placing}) · no flag near (${to.x}, ${to.y}) to reuse. Attack on (${to.x}, ${to.y}) cancelled.`,
      "combat", "error"
    );
    bindLaunchFlagOrders(state, to, undefined, NO_RAISE, ordersDeps);
    deps.renderHud();
    return;
  }
  if (needsNewFlag) deps.sendSetMuster(placeAt.x, placeAt.y, "HOLD");
  // A reused flag that stopped short or finished its orders has its refill paused (runtime-muster-tick.ts), so the
  // queued attack would wait on it forever; the attack is its new order, so send it Stay, which resumes the fill
  // (review of #3362).
  const reusedMuster = nearbyOwned?.tile.muster;
  if (nearbyOwned && reusedMuster && (reusedMuster.marchStopped !== undefined || reusedMuster.awaitingOrders !== undefined)) {
    sendGameMessage?.({ type: "SET_MUSTER", x: nearbyOwned.tile.x, y: nearbyOwned.tile.y, mode: "HOLD", focus: "NONE" });
  }
  // The launch sheet's "Then the flag" orders go to the flag this attack raises, once it is up and the attack sent.
  bindLaunchFlagOrders(state, to, placeKey, { raisingNew: needsNewFlag, joinsRaise: !nearbyOwned && pendingAtPlace !== undefined }, ordersDeps, now);
  const requestedAt = needsNewFlag ? now : nearbyOwned ? undefined : pendingAtPlace;
  state.pendingMusterAttacks.push({ targetX: to.x, targetY: to.y, fromX: from.x, fromY: from.y, musterTileKey, queuedAt: now, ...(requestedAt === undefined ? {} : { musterRequestedAt: requestedAt }) });
  // Watched flags tick every second while the pending attack is displayed.
  const watchTile = nearbyOwned ? nearbyOwned.tile : placeAt;
  deps.sendGameMessage?.({ type: "WATCH_MUSTER", x: watchTile.x, y: watchTile.y });
  const feedMsg = nearbyOwned
    ? `Reusing flag ${nearbyOwned.dist} tile${nearbyOwned.dist === 1 ? "" : "s"} from target · attack queued`
    : pendingAtPlace !== undefined || !needsNewFlag
      ? `Waiting for the flag at (${placeAt.x}, ${placeAt.y}) · attack queued`
      : planned && (planned.x !== from.x || planned.y !== from.y)
        ? `Raising a flag at (${planned.x}, ${planned.y}), back from the border · attack queued`
      : closest && ourMusterCount > 0
        ? `Closest flag is ${closest.dist} tiles away · staging a flag closer to the front`
        : `Staging a flag near (${to.x}, ${to.y}) · attack queued`;
  deps.pushFeed(feedMsg, "combat", "info");
  deps.renderHud();
};

/**
 * MUSTER_LIMIT answers only a request for a new flag, so an attack still waiting on one waits no longer: its next tick
 * moves it to a flag nearby or cancels it, and the flag that will never stand stops counting as one being placed. The
 * refusal names no tile; a flag the server did take has reached us before it, in the same stream.
 */
export const expireRefusedMusterFlags = (state: Pick<ClientState, "tiles" | "me" | "pendingMusterAttacks">, errorCode: string): void => {
  if (errorCode !== "MUSTER_LIMIT") return;
  for (const entry of state.pendingMusterAttacks) {
    if (entry.musterRequestedAt !== undefined && state.tiles.get(entry.musterTileKey)?.muster?.ownerId !== state.me) entry.musterRequestedAt = 0;
  }
};

export const dropStuckPendingMusterAttack = (
  state: Pick<ClientState, "tiles" | "me" | "musterTransitByCommand" | "dockPairs" | "musterFlagLimit">,
  entry: { targetX: number; targetY: number; fromX: number; fromY: number; musterTileKey: string; musterRequestedAt?: number },
  deps: {
    pushFeed: (message: string, type?: "combat" | "mission" | "error" | "info" | "alliance" | "tech", severity?: "info" | "success" | "warn" | "error") => void;
    keyFor: (x: number, y: number) => string;
    sendGameMessage: ((payload: unknown) => boolean) | undefined;
  }
): boolean => {
  if (entry.musterRequestedAt == null) return false;
  if (state.tiles.get(entry.musterTileKey)?.muster?.ownerId === state.me) return false;
  if (Date.now() - entry.musterRequestedAt <= MUSTER_FLAG_REQUEST_TIMEOUT_MS) return false;
  const fallback = findClosestOwnedMusterTile(state, entry.fromX, entry.fromY, entry.targetX, entry.targetY);
  if (fallback) {
    entry.musterTileKey = deps.keyFor(fallback.tile.x, fallback.tile.y);
    delete entry.musterRequestedAt;
    deps.sendGameMessage?.({ type: "WATCH_MUSTER", x: fallback.tile.x, y: fallback.tile.y });
    deps.pushFeed(
      `Muster flags full — attack on (${entry.targetX}, ${entry.targetY}) will use the flag at (${fallback.tile.x}, ${fallback.tile.y}) instead`,
      "combat",
      "warn"
    );
    return false;
  }
  deps.pushFeed(
    `Couldn't stage a flag near (${entry.targetX}, ${entry.targetY}) — attack cancelled. Check your muster flags (max ${state.musterFlagLimit}).`,
    "combat",
    "error"
  );
  return true;
};

type PendingMusterAttackEntry = ClientState["pendingMusterAttacks"][number];

/**
 * The launch slider lets a manual attack commit up to the whole manpower
 * pool, but a flag only stages up to its own cap (musterFlagCap) -- so a
 * commitment above that cap parked the attack on a flag that could never
 * fill. Asks the server, once per commitment, to expand the waiting flag
 * just enough to hold `required` (UPGRADE_MUSTER_CAP's fitManpower).
 */
export const fitPendingMusterFlagCapacity = (
  state: Pick<ClientState, "tiles" | "me" | "manpowerCap">,
  entry: PendingMusterAttackEntry,
  required: number,
  sendGameMessage: ((payload: unknown) => boolean) | undefined
): void => {
  if (entry.capFitRequestedFor === required) return;
  const flagTile = state.tiles.get(entry.musterTileKey);
  if (!flagTile?.muster || flagTile.muster.ownerId !== state.me) return;
  if (ownFlagCap(state.manpowerCap, flagTile.muster.capLevel) >= required) return;
  if (!sendGameMessage?.({ type: "UPGRADE_MUSTER_CAP", x: flagTile.x, y: flagTile.y, fitManpower: required })) return;
  entry.capFitRequestedFor = required;
};

/**
 * One parked attack that isn't funded yet: make sure its flag can hold the
 * commitment, then apply dropStuckPendingMusterAttack's give-up rules.
 * Returns true when the entry should be dropped.
 */
export const holdUnfundedPendingMusterAttack = (
  state: Pick<ClientState, "tiles" | "me" | "manpowerCap" | "musterTransitByCommand" | "dockPairs" | "musterFlagLimit">,
  entry: PendingMusterAttackEntry,
  required: number,
  deps: Parameters<typeof dropStuckPendingMusterAttack>[2]
): boolean => {
  fitPendingMusterFlagCapacity(state, entry, required, deps.sendGameMessage);
  return dropStuckPendingMusterAttack(state, entry, deps);
};
