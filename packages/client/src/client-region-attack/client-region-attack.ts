// Carries a multi-tile attack (Attack Connected Region, a box selection) inward and says how it ended.
// At launch only the tiles touching your land can be queued; the rest were skipped as "unreachable" and nothing ever
// came back for them, though the row promises "from the edge inward" and the sheet quotes the whole region. Fast
// playtest run 7, pt-warlord: "Attack Connected Region (33)" stopped at 16 left, with no word that it was over.
// Every follow-up is a tile of the confirmed attack, still held by the House it was confirmed against, sent through the
// same queue as a tap. It stops at a truce or an oath, when the pool and flags can't pay for one more, or on a cancel.
//
// Bounds: REGION_ATTACK_CAP attacks per client, each holding the tiles of one confirmed launch, dropped when it ends.
// Never persisted: a reload ends the follow-ups, as it does every other queued attack.
import { attackEffortFloorForTarget, isAttackEffortEligibleTarget, setAttackCommit } from "../client-attack-commit/client-attack-commit.js";
import { hasOwnAttackEnRoute } from "../client-attack-en-route-gate/client-attack-en-route-gate.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { pushFeedEntry, showCaptureAlert } from "../client-alerts/client-alerts.js";
import { attackSyncLog } from "../client-debug/client-debug.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

export const REGION_ATTACK_CAP = 4;
export const REGION_ATTACK_TICK_MS = 1_000;
/** Results and tile updates arrive on different sockets, so an attack is over only after this long with nothing under way. */
export const REGION_ATTACK_QUIET_MS = 4_000;

export type RegionAttackDeps = {
  pickOriginForTarget: (x: number, y: number) => Tile | undefined;
  isTileOwnedByAlly: (tile: Tile) => boolean;
  queueSpecificTargets: (targetKeys: string[]) => { queuedKeys: string[] };
  processActionQueue: () => boolean;
  /** Redraws the HUD once an ended attack is announced. */
  renderHud?: (() => void) | undefined;
};

type RegionAttack = {
  /** Target tile -> the House it was confirmed against. */
  owners: Map<string, string>;
  /** Targets already queued once: a tile that beat an attack back is not tried again. */
  sent: Set<string>;
  /** The chosen effort as a multiple of each target's floor. */
  effort: number;
  quietSince: number | undefined;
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
  const owners = new Map<string, string>();
  for (const key of launch.targetKeys) {
    const ownerId = state.tiles.get(key)?.ownerId;
    if (ownerId && ownerId !== state.me) owners.set(key, ownerId);
  }
  if (owners.size < 2) return;
  const tracker = trackerFor(state);
  const sent = new Set(launch.queuedKeys);
  const joined = tracker.attacks.filter((attack) => [...owners.keys()].some((key) => attack.owners.has(key)));
  for (const earlier of joined) {
    for (const [key, ownerId] of earlier.owners) if (!owners.has(key)) owners.set(key, ownerId);
    // A tile named again by the new launch is a new order for it, so only the others keep their "already tried".
    for (const key of earlier.sent) if (!launch.targetKeys.includes(key)) sent.add(key);
  }
  tracker.attacks = tracker.attacks.filter((attack) => !joined.includes(attack));
  tracker.attacks.push({ owners, sent, effort: launch.effort, quietSince: undefined, deps });
  while (tracker.attacks.length > REGION_ATTACK_CAP) {
    const dropped = tracker.attacks.shift();
    attackSyncLog("region-attack-evicted", { targets: dropped?.owners.size });
  }
  schedule(state, tracker);
};

/** The player cancelled attacks, or a new season began: nothing more is sent and nothing is announced. */
export const stopRegionAttacks = (state: object): void => {
  const tracker = trackers.get(state);
  if (!tracker) return;
  clearTimeout(tracker.timer);
  trackers.delete(state);
};

const schedule = (state: ClientState, tracker: Tracker): void => {
  if (tracker.timer !== undefined || tracker.attacks.length === 0) return;
  tracker.timer = setTimeout(() => {
    tracker.timer = undefined;
    for (const attack of [...tracker.attacks]) {
      const ended = advanceRegionAttack(state, attack, Date.now());
      if (!ended) continue;
      tracker.attacks = tracker.attacks.filter((other) => other !== attack);
      announceRegionAttack(state, attack, ended.outOfManpower, Date.now());
      attack.deps.renderHud?.();
    }
    if (trackers.get(state) === tracker) schedule(state, tracker);
  }, REGION_ATTACK_TICK_MS);
};

const underPact = (state: ClientState, tile: Tile, deps: RegionAttackDeps, nowMs: number): boolean =>
  deps.isTileOwnedByAlly(tile) || state.activeTruces.some((truce) => truce.otherPlayerId === tile.ownerId && truce.endsAt > nowMs);

const manpowerOnHand = (state: ClientState): number => {
  let held = 0;
  for (const tile of state.tiles.values()) if (tile.muster?.ownerId === state.me) held += tile.muster.amount;
  return state.manpower + held;
};

/** Sends what the front has reached; returns the end once nothing is under way or left to send. */
const advanceRegionAttack = (state: ClientState, attack: RegionAttack, nowMs: number): { outOfManpower: boolean } | undefined => {
  const next: Tile[] = [];
  let busy = false;
  let reserved = 0;
  const costOf = (tile: Tile): number => Math.ceil(attackEffortFloorForTarget(tile, state) * (isAttackEffortEligibleTarget(tile, nowMs) ? attack.effort : 1));
  for (const [key, ownerId] of attack.owners) {
    const tile = state.tiles.get(key);
    if (!tile || tile.ownerId !== ownerId) continue;
    if (hasOwnAttackEnRoute(state, tile.x, tile.y, nowMs) || state.actionQueue.some((entry) => entry.x === tile.x && entry.y === tile.y)) {
      busy = true;
      reserved += costOf(tile);
      continue;
    }
    if (!attack.sent.has(key) && !tile.fogged && !underPact(state, tile, attack.deps, nowMs) && attack.deps.pickOriginForTarget(tile.x, tile.y)) next.push(tile);
  }
  let onHand = next.length > 0 ? manpowerOnHand(state) - reserved : 0;
  const affordable = next.filter((tile) => {
    const cost = costOf(tile);
    if (cost > onHand) return false;
    onHand -= cost;
    return true;
  });
  if (affordable.length > 0) {
    for (const tile of affordable) {
      attack.sent.add(`${tile.x},${tile.y}`);
      if (attack.effort > 1 && isAttackEffortEligibleTarget(tile, nowMs)) setAttackCommit(state, tile.x, tile.y, costOf(tile), nowMs);
    }
    attack.deps.queueSpecificTargets(affordable.map((tile) => `${tile.x},${tile.y}`));
    attack.deps.processActionQueue();
    busy = true;
  }
  if (busy) {
    attack.quietSince = undefined;
    return undefined;
  }
  attack.quietSince ??= nowMs;
  return nowMs - attack.quietSince >= REGION_ATTACK_QUIET_MS ? { outOfManpower: next.length > 0 } : undefined;
};

const houseName = (state: ClientState, ownerIds: Iterable<string>): string => {
  const ids = [...new Set(ownerIds)];
  const id = ids[0];
  if (ids.length !== 1 || !id) return "";
  return id.startsWith("barbarian") ? "Insurgents" : state.playerNames.get(id) ?? "";
};

/** The result's words. `failed`: attacks that ended without the tile. */
export const regionAttackText = (input: { taken: number; total: number; failed: number; outOfManpower: boolean; from: string }): { title: string; detail: string; label: string } => {
  const left = input.total - input.taken;
  const from = input.from ? ` from ${input.from}` : "";
  if (left <= 0) return { title: "Region taken", detail: `All ${input.total} tiles${from}`, label: `Region taken · ${input.total} tiles` };
  const why = [
    input.failed > 0 ? `${input.failed} attack${input.failed === 1 ? "" : "s"} failed` : "",
    input.outOfManpower ? "out of manpower" : ""
  ].filter(Boolean).join(" · ");
  return {
    title: "Region attack over",
    detail: `Took ${input.taken} of ${input.total} tiles${from}${why ? ` · ${why}` : ""}`,
    label: `Took ${input.taken} of ${input.total}`
  };
};

/** All taken is good news: marker and feed. Anything left is why the front stopped, so it takes the warn card. */
const announceRegionAttack = (state: ClientState, attack: RegionAttack, outOfManpower: boolean, nowMs: number): void => {
  const keys = [...attack.owners.keys()];
  const isMine = (key: string): boolean => state.tiles.get(key)?.ownerId === state.me;
  const left = keys.filter((key) => !isMine(key));
  const failed = left.filter((key) => attack.sent.has(key)).length;
  const text = regionAttackText({ taken: keys.length - left.length, total: keys.length, failed, outOfManpower, from: houseName(state, attack.owners.values()) });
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
