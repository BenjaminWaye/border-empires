// Carries a multi-tile attack (Attack Connected Region, a box selection) inward and says how it ended.
// At launch only the tiles touching your land can be queued; the rest were skipped as "unreachable" and nothing ever
// came back for them, though the row promises "from the edge inward" and the sheet quotes the whole region. Fast
// playtest run 7, pt-warlord: "Attack Connected Region (33)" stopped at 16 left, with no word that it was over.
// Every follow-up is a tile of the confirmed attack, still held by the House it was confirmed against, sent through the
// same queue as a tap, at the effort and flag spot chosen for it. It stops at a truce, an oath or a new supply trade,
// when nothing can pay for one more, or on a cancel. With regiments on it first calls more of them, or waits for worn
// ones to heal (client-region-attack-regiments.ts).
//
// Bounds: REGION_ATTACK_CAP attacks per client (a further one joins the newest), each holding the tiles of its confirmed
// launches, dropped when it ends.
// Never persisted: a reload ends the follow-ups, as it does every other queued attack.
import { newcomerProtectionReason } from "../client-newcomer-protection/client-newcomer-protection.js";
import { REGIMENT_SIZE } from "@border-empires/shared";
import { attackEffortFloorForTarget, isAttackEffortEligibleTarget, setAttackCommit } from "../client-attack-commit/client-attack-commit.js";
import { hasOwnAttackEnRoute } from "../client-attack-en-route-gate/client-attack-en-route-gate.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { pushFeedEntry, showCaptureAlert } from "../client-alerts/client-alerts.js";
import { MUSTER_REMOTE_FUNDING_RADIUS_TILES } from "../client-muster-attack-gate/client-muster-attack-gate.js";
import { setMusterFlagPlan } from "../client-muster-flag-plan/client-muster-flag-plan.js";
import { regimentAttackDraw, regimentSizedAttackTarget } from "../client-regiments/client-regiments-attack-sheet.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { supplyTradeCountWithOwner } from "../client-supply-trade-attack-warning/client-supply-trade-attack-warning.js";
import { callReadyForRegion, callRegimentsForRegion } from "./client-region-attack-regiments.js";
import { chebyshevDistanceClient } from "../client-tile-action-support/client-tile-action-support.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

export const REGION_ATTACK_CAP = 4;
export const REGION_ATTACK_TICK_MS = 1_000;
/** Results and tile updates arrive on different sockets, so an attack is over only after this long with nothing under way. */
export const REGION_ATTACK_QUIET_MS = 4_000;
/** A fight whose result is late still counts as under way this long after it should have ended (DETACHED_ATTACK_GRACE_MS). */
const LATE_RESULT_GRACE_MS = 60_000;

/** How long it waits for regiments without sending an attack before it says it is over. */
export const REGION_ATTACK_WAIT_MS = 5 * 60_000;

export type RegionAttackDeps = {
  pickOriginForTarget: (x: number, y: number) => Tile | undefined;
  isTileOwnedByAlly: (tile: Tile) => boolean;
  queueSpecificTargets: (targetKeys: string[]) => { queuedKeys: string[] };
  processActionQueue: () => boolean;
  /** Calls and trains regiments for the front; without it the front only spends what its flags hold. */
  sendGameMessage?: ((payload: unknown) => boolean) | undefined;
  /** Redraws the HUD once an ended attack is announced. */
  renderHud?: (() => void) | undefined;
};

type RegionTarget = {
  /** The House it was confirmed against. */
  ownerId: string;
  /** The chosen effort as a multiple of the target's floor. */
  effort: number;
  /** Where the player put the flag this launch raises, if they chose. */
  flagSpot: { x: number; y: number } | undefined;
  /** Queued once already: a tile that beat an attack back is not tried again. */
  tried: boolean;
  /** Our attack on it lost. */
  failed: boolean;
};

type RegionAttack = {
  targets: Map<string, RegionTarget>;
  /** Houses whose supply trades the player agreed to end at launch. */
  tradesEnded: Set<string>;
  quietSince: number | undefined;
  /** Waiting for regiments since then. */
  waitingSince: number | undefined;
  /** It raised a flag of its own already: once is enough, or a full flag limit would refuse tile after tile. */
  raisedFlag: boolean;
  /** Its ready regiments were called to its flag. */
  calledReady: boolean;
  deps: RegionAttackDeps;
};

type Tracker = { attacks: RegionAttack[]; timer: ReturnType<typeof setTimeout> | undefined };
const trackers = new WeakMap<object, Tracker>();

const trackerFor = (state: object): Tracker => {
  let tracker = trackers.get(state);
  if (!tracker) trackers.set(state, (tracker = { attacks: [], timer: undefined }));
  return tracker;
};

/** Follows a launch of several tiles until its last attack is over. One that shares a tile with an earlier launch joins it. */
export const followRegionAttack = (
  state: ClientState,
  launch: { targetKeys: readonly string[]; queuedKeys: readonly string[]; effort: number },
  deps: RegionAttackDeps
): void => {
  const targets = new Map<string, RegionTarget>();
  const tradesEnded = new Set<string>();
  for (const key of launch.targetKeys) {
    const ownerId = state.tiles.get(key)?.ownerId;
    if (!ownerId || ownerId === state.me) continue;
    targets.set(key, { ownerId, effort: launch.effort, flagSpot: state.musterFlagPlanByTargetKey.get(key), tried: launch.queuedKeys.includes(key), failed: false });
    if (supplyTradeCountWithOwner(state, ownerId) > 0) tradesEnded.add(ownerId);
  }
  if (targets.size < 2) return;
  const tracker = trackerFor(state);
  const joined = tracker.attacks.filter((attack) => [...targets.keys()].some((key) => attack.targets.has(key)));
  const newest = tracker.attacks[tracker.attacks.length - 1];
  if (joined.length === 0 && newest && tracker.attacks.length >= REGION_ATTACK_CAP) joined.push(newest);
  for (const earlier of joined) {
    // A tile named again by the new launch is a new order for it; the others keep theirs, effort included.
    for (const [key, target] of earlier.targets) if (!targets.has(key)) targets.set(key, target);
    for (const ownerId of earlier.tradesEnded) tradesEnded.add(ownerId);
  }
  tracker.attacks = tracker.attacks.filter((attack) => !joined.includes(attack));
  tracker.attacks.push({ targets, tradesEnded, quietSince: undefined, waitingSince: undefined, raisedFlag: false, calledReady: false, deps });
  schedule(state, tracker);
};

/** The player cancelled attacks, or a new season began: nothing more is sent and nothing is announced. */
export const stopRegionAttacks = (state: object): void => {
  const tracker = trackers.get(state);
  if (!tracker) return;
  clearTimeout(tracker.timer);
  trackers.delete(state);
};

/** Disbanding a flag calls off the region attacks it could pay for, or its refund would raise a new one for them. */
export const stopRegionAttacksNearFlag = (state: ClientState, x: number, y: number): void => {
  const tracker = trackers.get(state);
  if (!tracker) return;
  const paysFor = (attack: RegionAttack): boolean => [...attack.targets.keys()].some((key) => {
    const tile = state.tiles.get(key);
    return tile !== undefined && chebyshevDistanceClient(tile.x, tile.y, x, y) <= MUSTER_REMOTE_FUNDING_RADIUS_TILES + 1;
  });
  tracker.attacks = tracker.attacks.filter((attack) => !paysFor(attack));
};

/** True for a tile of a running region attack: its orders wait on their flag longer before a refusal is shown. */
export const isRegionAttackTarget = (state: object, targetKey: string): boolean =>
  trackers.get(state)?.attacks.some((attack) => attack.targets.has(targetKey)) === true;

/** A combat result: an attack of ours on a followed tile that left it with its House was lost. */
export const noteRegionAttackResult = (state: ClientState, targetKey: string, attackerWon: boolean): void => {
  if (attackerWon) return;
  for (const attack of trackers.get(state)?.attacks ?? []) {
    const target = attack.targets.get(targetKey);
    if (target && state.tiles.get(targetKey)?.ownerId === target.ownerId) target.failed = true;
  }
};

const schedule = (state: ClientState, tracker: Tracker): void => {
  if (tracker.timer !== undefined || tracker.attacks.length === 0) return;
  tracker.timer = setTimeout(() => {
    tracker.timer = undefined;
    for (const attack of [...tracker.attacks]) {
      const ended = advanceRegionAttack(state, attack, Date.now());
      if (!ended) continue;
      tracker.attacks = tracker.attacks.filter((other) => other !== attack);
      announceRegionAttack(state, attack, ended.why, Date.now());
      attack.deps.renderHud?.();
    }
    if (trackers.get(state) === tracker) schedule(state, tracker);
  }, REGION_ATTACK_TICK_MS);
};

/** Why a tile that could be attacked is left alone: a pact made since the launch, or a new House's protection. */
const pactWith = (state: ClientState, tile: Tile, attack: RegionAttack, nowMs: number): string | undefined => {
  if (newcomerProtectionReason(tile, nowMs)) return "new House protected";
  if (attack.deps.isTileOwnedByAlly(tile)) return "oath sworn";
  if (state.activeTruces.some((truce) => truce.otherPlayerId === tile.ownerId && truce.endsAt > nowMs)) return "truce agreed";
  // The launch asked before ending the trades there were; one agreed since would end without a word.
  return tile.ownerId && !attack.tradesEnded.has(tile.ownerId) && supplyTradeCountWithOwner(state, tile.ownerId) > 0 ? "supply trade agreed" : undefined;
};

const underWay = (state: ClientState, tile: Tile, nowMs: number): boolean => {
  if (hasOwnAttackEnRoute(state, tile.x, tile.y, nowMs) || state.actionQueue.some((entry) => entry.x === tile.x && entry.y === tile.y)) return true;
  // hasOwnAttackEnRoute lets go when the fight should have ended; its result can still be on the way.
  for (const attack of state.detachedAttacksByCommandId.values()) {
    if (attack.targetX === tile.x && attack.targetY === tile.y && nowMs <= attack.resolvesAt + LATE_RESULT_GRACE_MS) return true;
  }
  return false;
};

/** A battle waits for fresher regiments below this share of full strength: the sheet's odds are for full ones. */
const BATTLE_READY_SHARE = 0.8;
const battleReady = (flag: Tile, anyStrength: boolean): number =>
  (flag.muster?.regiments ?? []).filter((regiment) => anyStrength || regiment.size >= REGIMENT_SIZE * BATTLE_READY_SHARE).length;

/**
 * What can pay for an attack on `target` from `origin`: the pool (never with regiments on), and the flags the server
 * lets fund it. A battle counts the regiments near full strength, the frontier what strength they all have left.
 * Six-player playtest 2026-12-29 (pt-predator): agreed to at 96%, a region's battle was fought at 50% by two
 * regiments its own open land had worn down to 105 between them.
 */
const manpowerFor = (state: ClientState, flags: readonly Tile[], origin: Tile, target: Tile, anyStrength = false): number => {
  const inBattle = regimentSizedAttackTarget(state.me, target);
  const inRegiments = flagsFillFromRegimentsOnly();
  return flags.reduce((sum, flag) => {
    const near = chebyshevDistanceClient(flag.x, flag.y, origin.x, origin.y) <= MUSTER_REMOTE_FUNDING_RADIUS_TILES || chebyshevDistanceClient(flag.x, flag.y, target.x, target.y) <= 1;
    return near ? sum + (inRegiments && inBattle ? battleReady(flag, anyStrength) * REGIMENT_SIZE : flag.muster?.amount ?? 0) : sum;
  }, inRegiments ? 0 : state.manpower);
};

/** Sends what the front has reached; returns why it ended once nothing is under way or left to send. */
const advanceRegionAttack = (state: ClientState, attack: RegionAttack, nowMs: number): { why: string[] } | undefined => {
  const next: Array<{ tile: Tile; target: RegionTarget; origin: Tile }> = [];
  const why = new Set<string>();
  let busy = false;
  let reserved = 0;
  const unreached: Array<{ tile: Tile; target: RegionTarget }> = [];
  const fighting: Array<{ tile: Tile; target: RegionTarget }> = [];
  let gaveUp = 0;
  const commitOf = (tile: Tile, target: RegionTarget): number => Math.ceil(attackEffortFloorForTarget(tile, state) * (isAttackEffortEligibleTarget(tile, nowMs) ? target.effort : 1));
  const costOf = (tile: Tile, target: RegionTarget): number => {
    const commit = commitOf(tile, target);
    return regimentAttackDraw(state.me, tile, commit, attackEffortFloorForTarget(tile, state)) ?? commit;
  };
  for (const [key, target] of attack.targets) {
    const tile = state.tiles.get(key);
    if (!tile || tile.ownerId !== target.ownerId) continue;
    if (underWay(state, tile, nowMs)) {
      busy = true;
      fighting.push({ tile, target });
      target.tried = true;
      reserved += costOf(tile, target);
      continue;
    }
    if (target.tried) {
      if (!target.failed) gaveUp += 1;
      continue;
    }
    const pact = pactWith(state, tile, attack, nowMs);
    const origin = tile.fogged ? undefined : attack.deps.pickOriginForTarget(tile.x, tile.y);
    if (pact) why.add(pact);
    else if (origin) next.push({ tile, target, origin });
    else unreached.push({ tile, target });
  }
  if (!attack.calledReady && flagsFillFromRegimentsOnly()) {
    const all = [...fighting, ...next, ...unreached];
    const from = all[0] && (next[0]?.origin ?? attack.deps.pickOriginForTarget(all[0].tile.x, all[0].tile.y));
    if (from) attack.calledReady = callReadyForRegion(state, from, all.map(({ tile, target }) => ({ tile, commit: commitOf(tile, target) })), attack.deps.sendGameMessage, nowMs);
  }
  const flags = next.length > 0 ? [...state.tiles.values()].filter((tile) => tile.muster?.ownerId === state.me) : [];
  // Battles first: open land would wear down the regiments they need.
  if (flagsFillFromRegimentsOnly()) next.sort((a, b) => Number(regimentSizedAttackTarget(state.me, b.tile)) - Number(regimentSizedAttackTarget(state.me, a.tile)));
  const payable = (anyStrength: boolean): typeof next => next.filter(({ tile, target, origin }) => {
    const cost = costOf(tile, target);
    if (reserved + cost > manpowerFor(state, flags, origin, tile, anyStrength)) return false;
    reserved += cost;
    return true;
  });
  const going = payable(false);
  if (going.length === 0 && !busy && next.length > 0 && flagsFillFromRegimentsOnly()) {
    const costs = [...next, ...unreached].map(({ tile, target }) => ({ tile, commit: commitOf(tile, target) }));
    const call = callRegimentsForRegion(state, next[0]!.origin, costs, attack.deps.sendGameMessage, nowMs);
    attack.waitingSince ??= nowMs;
    if (call === "coming" && nowMs - attack.waitingSince < REGION_ATTACK_WAIT_MS) busy = true;
    else if (call === "raise" && !attack.raisedFlag) {
      attack.raisedFlag = true;
      going.push(next[0]!);
    } else {
      // No fresher ones are coming: the worn ones fight.
      going.push(...payable(true));
    }
  }
  if (going.length > 0) {
    attack.waitingSince = undefined;
    for (const { tile, target } of going) {
      target.tried = true;
      if (target.effort !== 1 && isAttackEffortEligibleTarget(tile, nowMs)) setAttackCommit(state, tile.x, tile.y, commitOf(tile, target), nowMs);
      if (target.flagSpot) setMusterFlagPlan(state, tile, target.flagSpot, nowMs);
    }
    attack.deps.queueSpecificTargets(going.map(({ tile }) => `${tile.x},${tile.y}`));
    attack.deps.processActionQueue();
    busy = true;
  }
  if (busy) {
    attack.quietSince = undefined;
    return undefined;
  }
  attack.quietSince ??= nowMs;
  if (nowMs - attack.quietSince < REGION_ATTACK_QUIET_MS) return undefined;
  if (next.length > 0 || (gaveUp > 0 && flagsFillFromRegimentsOnly())) why.add(flagsFillFromRegimentsOnly() ? "out of regiments" : "out of manpower");
  if (unreached.length > 0) why.add(`${unreached.length} out of reach`);
  return { why: [...why] };
};

const houseName = (state: ClientState, ownerIds: Iterable<string>): string => {
  const ids = [...new Set(ownerIds)];
  const id = ids[0];
  if (ids.length !== 1 || !id) return "";
  return id.startsWith("barbarian") ? "Insurgents" : state.playerNames.get(id) ?? "";
};

/** The result's words. `failed`: attacks that were beaten back; `why`: what kept the rest from being tried. */
export const regionAttackText = (input: { taken: number; total: number; failed: number; why: readonly string[]; from: string }): { title: string; detail: string; label: string } => {
  const left = input.total - input.taken;
  const from = input.from ? ` from ${input.from}` : "";
  if (left <= 0) return { title: "Region taken", detail: `All ${input.total} tiles${from}`, label: `Region taken · ${input.total} tiles` };
  const why = [
    input.failed > 0 ? `${input.failed} attack${input.failed === 1 ? "" : "s"} failed` : "",
    ...input.why
  ].filter(Boolean).join(" · ");
  return {
    title: "Region attack over",
    detail: `Took ${input.taken} of ${input.total} tiles${from}${why ? ` · ${why}` : ""}`,
    label: `Took ${input.taken} of ${input.total}`
  };
};

/** All taken is good news: marker and feed. Anything left is why the front stopped, so it takes the warn card. */
const announceRegionAttack = (state: ClientState, attack: RegionAttack, why: readonly string[], nowMs: number): void => {
  const keys = [...attack.targets.keys()];
  const isMine = (key: string): boolean => state.tiles.get(key)?.ownerId === state.me;
  const left = keys.filter((key) => !isMine(key));
  const failed = left.filter((key) => attack.targets.get(key)?.failed).length;
  const text = regionAttackText({ taken: keys.length - left.length, total: keys.length, failed, why, from: houseName(state, [...attack.targets.values()].map((target) => target.ownerId)) });
  const focus = state.tiles.get(left[0] ?? keys[keys.length - 1] ?? "");
  if (!focus) return;
  const bad = left.length > 0;
  pushFeedEntry(state, {
    title: text.title, text: text.detail, type: "combat", severity: bad ? "warn" : "success", at: nowMs,
    focusX: focus.x, focusY: focus.y, actionLabel: "Center", ...(bad ? { feedOnly: true } : {})
  });
  showActionMarker(focus.x, focus.y, text.label, nowMs);
  // A lost town or AFC matters more than a finished attack.
  if (!bad || (state.captureAlert?.tone === "error" && state.captureAlert.until > nowMs)) return;
  showCaptureAlert(state, text.title, text.detail, "warn", undefined, { x: focus.x, y: focus.y });
};
