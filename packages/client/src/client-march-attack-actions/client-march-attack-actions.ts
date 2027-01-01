// "March Attack" rows on a hostile tile too deep in enemy territory to attack
// directly: march an existing muster flag there, or raise a new flag on the
// owned tile with the shortest march route to the target and march it. Both open the same March-To
// commit sheet (handleArrowGestureConfirm) a flag's own "March To…" opens,
// which sends SET_MUSTER MARCH -- the server creates the flag on that tile in
// MARCH mode when none is there yet (handleSetMusterCommand), so a new flag
// needs no separate HOLD step first.

import { newcomerProtectionReason } from "../client-newcomer-protection/client-newcomer-protection.js";
import { MUSTER_MARCH_MAX_DISTANCE_TILES, musterMarchDistanceTiles } from "@border-empires/shared";
import { marchRouteStepsFromTarget, type MarchRouteState } from "./client-march-route.js";
import { handleArrowGestureConfirm, type ArrowGestureConfirmDeps } from "../client-arrow-gesture-confirm.js";
import { isMusterUnlocked } from "../client-muster-unlock/client-muster-unlock-storage.js";
import { nearestEnemyWithin } from "../client-muster-flag-plan/client-muster-flag-spot.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { ownTileSiegeAt } from "../client-muster-siege/client-muster-siege.js";
import { marchStoppedFlagFor } from "./client-march-stopped.js";
import { NO_LAND_ROUTE_REASON } from "../client-march-sheet-truth/client-march-sheet-truth.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef, TileMenuView } from "../client-types.js";
import { attackEnRouteRow, hasOwnAttackEnRoute, type AttackEnRouteState } from "../client-attack-en-route-gate/client-attack-en-route-gate.js";

// One fixed id per listed flag, since TileActionDef["id"] is a closed union.
export const MARCH_ATTACK_FLAG_ACTION_IDS = ["march_attack_flag", "march_attack_flag_2", "march_attack_flag_3"] as const;
export const MARCH_ATTACK_NEW_FLAG_ACTION_ID = "march_attack_new_flag";
export const MARCH_ATTACK_ACTION_IDS: readonly string[] = [...MARCH_ATTACK_FLAG_ACTION_IDS, MARCH_ATTACK_NEW_FLAG_ACTION_ID];

export type MarchAttackOrigin = { x: number; y: number; distance: number };
export type MarchAttackOptions = { flags: MarchAttackOrigin[]; newFlag?: MarchAttackOrigin };

type MarchAttackState = MarchRouteState &
  Pick<ClientState, "musterFlagLimit" | "incomingAttacksByTile" | "authEmail" | "bridgeDebugSeasonId" | "activeTruces"> & Partial<Pick<ClientState, "allies">>;

const originKey = (origin: { x: number; y: number }): string => `${origin.x},${origin.y}`;

/**
 * How far behind the front a new flag may go up to stand clear of the enemy. Beside an Insurgent camp it was taken twice
 * before its regiments arrived, and the player had not chosen the spot (six-player playtest 2027-01-01, pt-oldphone).
 */
const SAFE_FLAG_EXTRA_TILES = 8;

const byDistance = (a: MarchAttackOrigin, b: MarchAttackOrigin): number => a.distance - b.distance || a.x - b.x || a.y - b.y;

/**
 * Every way to march on (target.x, target.y), ranked by real route length
 * (`distance`, see marchRouteStepsFromTarget) so a tile across water with no
 * dock or bridge crossing is never offered: the player's own flags with a
 * route in range (shortest first, at most one per action id, besieged flags
 * left out since the server refuses to march them), and the owned land tile
 * with the shortest route to raise a new flag on -- only while the player is
 * under their flag cap. Every origin also stays within the server's
 * straight-line march cap, which it checks on SET_MUSTER.
 */
export const marchAttackOptions = (state: MarchAttackState, target: { x: number; y: number }, nowMs = Date.now()): MarchAttackOptions => {
  let flagCount = 0;
  for (const tile of state.tiles.values()) if (tile.muster?.ownerId === state.me) flagCount += 1;
  const canRaiseFlag = flagCount < state.musterFlagLimit;
  const flags: MarchAttackOrigin[] = [];
  let newFlag: MarchAttackOrigin | undefined;
  // With regiments on, a new flag stands empty until they walk up, so it goes up a little behind the front.
  const staged = flagsFillFromRegimentsOnly();
  let safeFlag: MarchAttackOrigin | undefined;
  const spotSettled = (distance: number): boolean => newFlag !== undefined && (!staged || safeFlag !== undefined || distance > newFlag.distance + SAFE_FLAG_EXTRA_TILES);
  let doneAt: number | undefined;
  marchRouteStepsFromTarget(state, target, nowMs, undefined, {
    reached: (key, distance) => {
      const tile = state.tiles.get(key);
      if (!tile || tile.ownerId !== state.me || tile.terrain !== "LAND") return;
      if (musterMarchDistanceTiles(tile.x, tile.y, target.x, target.y) > MUSTER_MARCH_MAX_DISTANCE_TILES) return;
      if (ownTileSiegeAt(state, tile.x, tile.y, nowMs)) return;
      const candidate = { x: tile.x, y: tile.y, distance };
      if (tile.muster?.ownerId === state.me) flags.push(candidate);
      else {
        if (!newFlag || byDistance(candidate, newFlag) < 0) newFlag = candidate;
        if (staged && distance <= newFlag.distance + SAFE_FLAG_EXTRA_TILES && (!safeFlag || byDistance(candidate, safeFlag) < 0) && nearestEnemyWithin(state, tile.x, tile.y, nowMs) === undefined) safeFlag = candidate;
      }
      // Reached in step order: once every row is filled, finish this level
      // (for a deterministic tiebreak) and stop.
      if (doneAt === undefined && flags.length >= MARCH_ATTACK_FLAG_ACTION_IDS.length && (spotSettled(distance) || !canRaiseFlag)) doneAt = distance;
    },
    doneAtSteps: () => doneAt
  });
  flags.sort(byDistance);
  newFlag = safeFlag ?? newFlag;
  return {
    flags: flags.slice(0, MARCH_ATTACK_FLAG_ACTION_IDS.length),
    ...(newFlag && canRaiseFlag ? { newFlag } : {})
  };
};

const flagModeText = (tile: Tile | undefined): string => {
  const muster = tile?.muster;
  if (muster?.mode === "MARCH" && muster.targetX !== undefined && muster.targetY !== undefined) {
    return `redirects its march on (${muster.targetX}, ${muster.targetY})`;
  }
  return muster?.mode === "ADVANCE" ? "stops advancing" : "leaves Hold";
};

/** Why no march was offered because mustering is still locked. */
export const MUSTER_LOCKED_REASON = "Muster flags unlock once you meet an enemy";

/**
 * True when some owned land tile that could raise a flag (not under siege, as marchAttackOptions requires) is
 * within the straight-line march cap of `target`, route or not.
 */
const ownedLandInMarchRange = (state: MarchAttackState, target: { x: number; y: number }, nowMs: number): boolean => {
  for (const tile of state.tiles.values()) {
    if (tile.ownerId !== state.me || tile.terrain !== "LAND") continue;
    if (ownTileSiegeAt(state, tile.x, tile.y, nowMs)) continue;
    if (musterMarchDistanceTiles(tile.x, tile.y, target.x, target.y) <= MUSTER_MARCH_MAX_DISTANCE_TILES) return true;
  }
  return false;
};

/** Why `options` holds no way to march, or undefined when there is one. */
const marchUnavailableReason = (options: MarchAttackOptions, state: MarchAttackState, target: { x: number; y: number }, nowMs: number): string | undefined => {
  if (options.flags.length === 0 && !isMusterUnlocked(state.authEmail, state.bridgeDebugSeasonId)) return MUSTER_LOCKED_REASON;
  if (options.flags.length > 0 || options.newFlag) return undefined;
  const flagCount = [...state.tiles.values()].filter((t) => t.muster?.ownerId === state.me).length;
  if (flagCount >= state.musterFlagLimit) return `Muster flags full (${flagCount}/${state.musterFlagLimit}) and none can march here`;
  // Land in range but no route to it: water (or mountains) in the way, so say that rather than offer an attack
  // whose march would stop with "No land route" after Go (Playtest Run 7, PR 5).
  return ownedLandInMarchRange(state, target, nowMs)
    ? NO_LAND_ROUTE_REASON
    : `No muster flag or owned tile within march range (${MUSTER_MARCH_MAX_DISTANCE_TILES} tiles)`;
};

/**
 * The March Attack rows for a hostile `tile`, or why there are none: [] with
 * no reason for a tile a march never attacks (own, or a truced empire -- the
 * flag would just sit at the border with its manpower locked), else the
 * reason no flag or tile can march on it. Each row carries its origin as
 * originKey so a click dispatches the origin it names.
 */
export const buildMarchAttackActions = (
  tile: Tile,
  state: MarchAttackState,
  nowMs = Date.now()
): { rows: TileActionDef[]; unavailableReason?: string } => {
  if (!tile.ownerId || tile.ownerId === state.me) return { rows: [] };
  if (state.activeTruces.some((truce) => truce.otherPlayerId === tile.ownerId && truce.endsAt > nowMs)) return { rows: [] };
  const protectedReason = newcomerProtectionReason(tile, nowMs);
  if (protectedReason) return { rows: [], unavailableReason: protectedReason };
  const options = marchAttackOptions(state, tile, nowMs);
  const unavailableReason = marchUnavailableReason(options, state, tile, nowMs);
  if (unavailableReason) return { rows: [], unavailableReason };
  // A march here already stopped for want of a land route (MusterState.marchStopped): the same Go would only stop
  // again, so say why instead of offering it (round 2, pt-oldphone: three Go presses, nothing ever marched).
  const stoppedFrom = marchStoppedFlagFor(state, tile);
  const noRoute = (from: { x: number; y: number }): Pick<TileActionDef, "disabled" | "disabledReason"> =>
    ({ disabled: true, disabledReason: `No land route here: a march from (${from.x}, ${from.y}) stopped` });
  const rows: TileActionDef[] = options.flags.map((flag, index) => ({
    id: MARCH_ATTACK_FLAG_ACTION_IDS[index]!,
    label: `March Attack from Flag (${flag.x}, ${flag.y})`,
    detail: `${flag.distance}-tile route · the flag ${flagModeText(state.tiles.get(originKey(flag)))} and fights its way here.`,
    originKey: originKey(flag),
    ...(stoppedFrom ? noRoute(stoppedFrom) : { disabled: false })
  }));
  if (options.newFlag) {
    const { x, y, distance } = options.newFlag;
    rows.push({
      id: MARCH_ATTACK_NEW_FLAG_ACTION_ID,
      label: "March Attack from New Flag",
      // A flag with four regiments was simply missing here, and nothing said why (playtest 2026-12-30, pt-warlord).
      ...(options.flags.length === 0 && [...state.tiles.values()].some((t) => t.muster?.ownerId === state.me) ? { cost: "yours can't reach" } : {}),
      detail: `Raises a muster flag at (${x}, ${y}), a ${distance}-tile route away, which musters troops then marches here.`,
      originKey: originKey(options.newFlag),
      ...(stoppedFrom ? noRoute(stoppedFrom) : { disabled: false })
    });
  }
  return { rows };
};

export const MARCH_TO_PICK_ORIGIN_ACTION_ID = "march_to_pick_origin";

/**
 * The single March To button on an unexplored tile: the player wants to
 * scout that way rather than claim that exact tile. Pressing it starts
 * picking where to march from (client-march-origin-picking/), so the button
 * itself names no origin -- it is only disabled, with the reason, when no
 * flag or owned tile could march there at all. `locked` is set while
 * mustering is still locked, so the caller can offer something else.
 */
export const buildMarchToAction = (
  target: { x: number; y: number },
  state: MarchAttackState,
  nowMs = Date.now()
): { action: TileActionDef; locked: boolean } => {
  const options = marchAttackOptions(state, target, nowMs);
  const reason = marchUnavailableReason(options, state, target, nowMs);
  const detail =
    options.flags.length > 0
      ? "Pick one of your nearby muster flags, or a tile of your land to raise a new flag on, to march from."
      : "Pick a tile of your land to raise a muster flag on; it marches here, claiming land on the way.";
  return {
    action: {
      id: MARCH_TO_PICK_ORIGIN_ACTION_ID,
      label: "March To",
      detail,
      disabled: Boolean(reason),
      ...(reason ? { disabledReason: reason } : {})
    },
    locked: reason === MUSTER_LOCKED_REASON
  };
};

// The disabled reason buildTileActions puts on Launch Attack when the target
// has no bordering origin tile or dock (client-tile-action-logic.ts). Keyed on
// it so ally tiles (no Launch Attack row) and spawn-shielded targets (a
// different reason) never get March Attack rows.
const NO_BORDERING_ORIGIN_REASON = "No bordering origin tile or linked dock";

/**
 * Puts the March Attack rows at the top of a deep hostile tile's menu: in
 * place of its disabled "Launch Attack" (no bordering origin), or on a
 * fogged enemy tile, whose menu (foggedTileActions) has no attack row at all.
 * When no march is possible the disabled Launch Attack row stays and says
 * why. Idempotent across re-renders.
 */
export const injectMarchAttackActions = (
  view: TileMenuView,
  tile: Tile,
  state: MarchAttackState & AttackEnRouteState & Pick<ClientState, "allies">
): void => {
  if (view.actions.some((action) => MARCH_ATTACK_ACTION_IDS.includes(action.id))) return;
  const launch = view.actions.find((action) => action.id === "launch_attack");
  const deepEnemy = launch
    ? launch.disabled === true && launch.disabledReason === NO_BORDERING_ORIGIN_REASON
    : Boolean(tile.fogged && tile.terrain === "LAND" && tile.ownerId && tile.ownerId !== state.me && !state.allies.includes(tile.ownerId));
  if (!deepEnemy) return;
  // An own march on this tile is already under way: a second would be refused LOCKED.
  if (hasOwnAttackEnRoute(state, tile.x, tile.y)) {
    view.actions = launch ? view.actions.map((action) => (action === launch ? attackEnRouteRow(state, tile) : action)) : [attackEnRouteRow(state, tile), ...view.actions];
    return;
  }
  const { rows, unavailableReason } = buildMarchAttackActions(tile, state);
  if (rows.length === 0) {
    if (!unavailableReason) return;
    const explained: TileActionDef = { ...(launch ?? { id: "launch_attack", label: "Launch Attack" }), disabled: true, disabledReason: unavailableReason };
    view.actions = launch ? view.actions.map((action) => (action === launch ? explained : action)) : [explained, ...view.actions];
    return;
  }
  // The region row's "No bordering origin tile" read as a contradiction beside a live march Attack (Run 7, Day 13).
  const unreachableRegion = (action: TileActionDef): boolean =>
    action.id === "attack_connected_region" && action.disabled === true && action.disabledReason === NO_BORDERING_ORIGIN_REASON;
  view.actions = [...rows, ...view.actions.filter((action) => action !== launch && !unreachableRegion(action))];
  view.tabs = ["actions", ...view.tabs.filter((tab) => tab !== "actions")];
};

/**
 * Handles a March Attack row: recomputes the options (the menu may be a few
 * ticks stale) and opens the March-To commit sheet from the origin the row
 * named (`rowOriginKey`, the button's data-origin-key) -- only if that
 * origin is still valid, never a different flag that has since moved into
 * the row's slot. Returns false for any other action id.
 */
export const dispatchMarchAttackAction = (
  actionId: string,
  target: { x: number; y: number },
  rowOriginKey: string | undefined,
  state: MarchAttackState & Parameters<typeof handleArrowGestureConfirm>[0],
  deps: ArrowGestureConfirmDeps
): boolean => {
  if (!MARCH_ATTACK_ACTION_IDS.includes(actionId)) return false;
  const options = marchAttackOptions(state, target);
  const isFlagRow = actionId !== MARCH_ATTACK_NEW_FLAG_ACTION_ID;
  const candidates = isFlagRow ? options.flags : options.newFlag ? [options.newFlag] : [];
  const origin = candidates.find((candidate) => originKey(candidate) === rowOriginKey);
  if (!origin) {
    deps.pushFeed(
      isFlagRow ? "That flag can no longer march on this tile." : "That tile can no longer raise a new flag to march on this tile.",
      "combat",
      "warn"
    );
    return true;
  }
  handleArrowGestureConfirm(state, { x: origin.x, y: origin.y }, { x: target.x, y: target.y }, deps, { newFlag: !isFlagRow });
  return true;
};
