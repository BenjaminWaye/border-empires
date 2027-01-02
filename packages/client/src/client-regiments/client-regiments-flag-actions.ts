// A muster flag's regiment controls (owner 2026-12-23: with flags filling only from regiments, the flag had no way
// to get them -- "no option to build more regiments in nearby towns or AFC"). On your own flag while regiments are
// on: Call Regiment sends the nearest waiting regiment, Call All sends every waiting one, and Train Regiment queues
// one at the nearest town or AFC with room (it still has to be called once trained). Each sends the same command the
// Regiments card and the Build list do (SEND_REGIMENT, TRAIN_REGIMENT); nothing changes locally until the server's
// REGIMENTS push.
import { REGIMENT_SIZE, homedRegimentCount, regimentHomeAt, regimentHomePlace, regimentMarchMs, type RegimentHome, type RegimentState, wrappedChebyshevDistance } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { serverClock } from "../client-server-clock/client-server-clock.js";
import { regimentHomeLost } from "./client-regiments-guard.js";
import { clientRegiments } from "./client-regiments-state.js";
import { regimentTimeLeft } from "./client-regiments-time.js";
import { regimentStrengthText } from "./client-regiments-strength.js";
import { ownFlagRegiments, sendWeakestHomeRow, weakestFlagRegiment } from "./client-regiments-on-flag.js";

export const CALL_REGIMENT_ACTION = "muster_call_regiment" as const;
export const CALL_ALL_REGIMENTS_ACTION = "muster_call_all_regiments" as const;
export const TRAIN_REGIMENT_FOR_FLAG_ACTION = "muster_train_regiment" as const;
export const SEND_REGIMENT_HOME_ACTION = "muster_send_regiment_home" as const;
/** These are pressed several times in a row (owner 2026-12-23: "be able to press it multiple times"), so the flag
 * menu stays open after them; it re-renders in place when the server's REGIMENTS push lands. */
export const REGIMENT_FLAG_ACTION_IDS: ReadonlySet<string> = new Set([CALL_REGIMENT_ACTION, CALL_ALL_REGIMENTS_ACTION, TRAIN_REGIMENT_FOR_FLAG_ACTION, SEND_REGIMENT_HOME_ACTION]);

/** The rows every flag of yours shows, whatever its regiments do; the others come and go. */
export const STEADY_REGIMENT_ROWS: ReadonlySet<string> = new Set([TRAIN_REGIMENT_FOR_FLAG_ACTION, CALL_REGIMENT_ACTION]);

type FlagRegimentState = Pick<ClientState, "me" | "tiles" | "manpower">;

const minutes = (ms: number): string => regimentTimeLeft(ms);
const marchMs = (regiment: RegimentState, flag: { x: number; y: number }): number => regimentMarchMs(regiment.homeX, regiment.homeY, flag.x, flag.y);

/** Your waiting regiments, nearest to `flag` first; not the ones refilling before they go back to their flag. */
export const waitingRegimentsFor = (flag: { x: number; y: number }): RegimentState[] =>
  (clientRegiments()?.regiments ?? []).filter((regiment) => regiment.status === "STATIONED" && regiment.size >= 1 && regiment.forFlagX === undefined).sort((a, b) => marchMs(a, flag) - marchMs(b, flag));

const countdown = regimentTimeLeft;

/** Your regiments marching to `flag`, soonest first. */
export const onTheWayTo = (flag: { x: number; y: number }): RegimentState[] =>
  (clientRegiments()?.regiments ?? [])
    .filter((regiment) => regiment.status === "MARCHING" && regiment.targetX === flag.x && regiment.targetY === flag.y)
    .sort((a, b) => (a.arrivesAt ?? 0) - (b.arrivesAt ?? 0));

/**
 * "2 regiments on the way, first in 6s." for the flag's status lines (the flag menu, the Flags tracker); "" when
 * none is marching to it. Owner 2026-12-23: "Still nothing that says that regiments are marching towards the flag
 * after pressing call regiments". `now` is server time.
 */
/** Your regiments training for `flag` (Train Regiment on it): they march there once trained. Soonest first. */
export const trainingFor = (flag: { x: number; y: number }): RegimentState[] =>
  (clientRegiments()?.regiments ?? [])
    .filter((regiment) => regiment.status === "TRAINING" && regiment.forFlagX === flag.x && regiment.forFlagY === flag.y)
    .sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0));

/** How many regiments are marching to `flag` or training for it. */
export const regimentsComing = (flag: { x: number; y: number }): number => onTheWayTo(flag).length + trainingFor(flag).length;

/** Your regiments `flag` sent home to refill: they come back by themselves (sim regiment-flag-supply.ts). */
export const refillingFor = (flag: { x: number; y: number }): RegimentState[] =>
  (clientRegiments()?.regiments ?? []).filter((regiment) => regiment.status !== "TRAINING" && regiment.forFlagX === flag.x && regiment.forFlagY === flag.y);

export const regimentsOnTheWayNote = (flag: { x: number; y: number }, now = Date.now() + serverClock.offsetMs()): string => {
  const onWay = onTheWayTo(flag);
  const first = onWay[0];
  const training = trainingFor(flag);
  const next = training[0];
  const trainingNote = next ? `${training.length === 1 ? "1 regiment" : `${training.length} regiments`} training for this flag, first ready in ${countdown((next.readyAt ?? now) - now)}.` : "";
  const away = refillingFor(flag).length;
  const refillingNote = away > 0 ? `${away === 1 ? "1 regiment" : `${away} regiments`} refilling at home.` : "";
  if (!first) return [trainingNote, refillingNote].filter(Boolean).join(" ");
  const eta = countdown((first.arrivesAt ?? now) - now);
  const marching = onWay.length === 1 ? `1 regiment on the way, arrives in ${eta}.` : `${onWay.length} regiments on the way, first in ${eta}.`;
  return [marching, trainingNote, refillingNote].filter(Boolean).join(" ");
};

/** When each of your training regiments is ready (queued orders count too). */
const trainingReadyAts = (): number[] =>
  (clientRegiments()?.regiments ?? []).flatMap((regiment) => (regiment.status === "TRAINING" && regiment.readyAt !== undefined ? [regiment.readyAt] : []));

/** How long until your next regiment finishes training, as "45s"; undefined when none is training. */
export const nextTrainedIn = (now: number): string | undefined => {
  const readyAts = trainingReadyAts();
  return readyAts.length > 0 ? countdown(Math.min(...readyAts) - now) : undefined;
};

/**
 * The Train row's own line while regiments train, so the countdown shows without opening the row's detail (owner
 * 2026-12-23: "see a timer for regiments are training when I press train regiments from the flag"): "Ready in 45s"
 * for one, "3 training · next in 45s" for more. Undefined when none is training. `now` is server time.
 */
export const trainingRowText = (now: number): string | undefined => {
  const readyAts = trainingReadyAts();
  if (readyAts.length === 0) return undefined;
  const next = countdown(Math.min(...readyAts) - now);
  return readyAts.length === 1 ? `Ready in ${next}` : `${readyAts.length} training · next in ${next}`;
};

/** The Train row's status: "Next ready in 45s · 3 training, all in 2m 45s"; undefined when none is training. `now` is server time. */
export const trainingStatus = (now: number): string | undefined => {
  const readyAts = trainingReadyAts();
  if (readyAts.length === 0) return undefined;
  const next = `Next ready in ${countdown(Math.min(...readyAts) - now)}`;
  return readyAts.length === 1 ? next : `${next} · ${readyAts.length} training, all in ${countdown(Math.max(...readyAts) - now)}`;
};

/** A home that can train now, and how many more it holds. */
export type TrainHome = { x: number; y: number; label: string; room: number; kind: RegimentHome["kind"] };

/** Your towns and AFCs with room for one more regiment, nearest to `flag` first. */
export const openTrainHomes = (state: Pick<FlagRegimentState, "me" | "tiles">, flag: { x: number; y: number }): TrainHome[] => {
  const regiments = clientRegiments()?.regiments ?? [];
  const onFlags = ownFlagRegiments(state);
  const out: Array<TrainHome & { distance: number }> = [];
  for (const tile of state.tiles.values()) {
    const home = regimentHomeAt(tile, state.me);
    if (!home || !home.active) continue;
    const room = home.capacity - homedRegimentCount(regiments, onFlags, tile.x, tile.y);
    if (room <= 0) continue;
    const distance = wrappedChebyshevDistance(tile.x, tile.y, flag.x, flag.y);
    out.push({ x: tile.x, y: tile.y, label: home.kind === "town" ? (tile.town?.name ?? "town") : regimentHomePlace(home.kind), room, kind: home.kind, distance });
  }
  return out.sort((a, b) => a.distance - b.distance);
};

/** The nearest town or AFC of yours that can train one more regiment now; undefined when none has room. */
export const nearestTrainHome = (state: FlagRegimentState, flag: Tile): TrainHome | undefined => openTrainHomes(state, flag)[0];

/** The flag menu's regiment rows for your own flag; none for anyone else's flag or while regiments are off. */
export const regimentFlagActions = (tile: Tile, state: FlagRegimentState, now = Date.now() + serverClock.offsetMs()): TileActionDef[] => {
  if (!clientRegiments() || !tile.muster || tile.muster.ownerId !== state.me) return [];
  const out: TileActionDef[] = [];
  // Training always leads: it led only while nobody waited, so an order swapped the rows under the next tap
  // (six-player playtest 2027-01-05, pt-oldphone).
  const home = nearestTrainHome(state, tile);
  const training = trainingStatus(now);
  const why = !home ? "Your towns and AFCs are full" : (state.manpower ?? 0) < REGIMENT_SIZE ? `Needs ${REGIMENT_SIZE} manpower` : "";
  out.push({
    id: TRAIN_REGIMENT_FOR_FLAG_ACTION,
    label: "Train Regiment",
    cost: trainingRowText(now) ?? (home ? `${REGIMENT_SIZE} MP · at ${home.label}` : `${REGIMENT_SIZE} MP`),
    detail: [
      training,
      home
        ? `Train one at ${home.label} (${home.x}, ${home.y}), the nearest with room, for ${REGIMENT_SIZE} manpower. Orders queue; it marches here once trained.`
        : "Every town and AFC of yours holds as many regiments as it can."
    ].filter(Boolean).join(". "),
    flagMenu: true,
    ...(home ? { targetKey: `${home.x},${home.y}` } : {}),
    ...(why ? { disabled: true, disabledReason: why } : { disabled: false })
  });
  const waiting = waitingRegimentsFor(tile);
  const nearest = waiting[0];
  const nextReady = nextTrainedIn(now);
  const onWay = onTheWayTo(tile);
  const first = onWay[0];
  const last = onWay[onWay.length - 1];
  // Owner 2026-12-23: after Call All "I see no regiments on the way" -- so the row says what is marching here.
  const onWayText = first && last ? `${onWay.length} on the way · first in ${countdown((first.arrivesAt ?? now) - now)}` : undefined;
  const onWayDetail = first && last
    ? `${onWay.length} regiment${onWay.length === 1 ? " is" : "s are"} marching here: the first arrives in ${countdown((first.arrivesAt ?? now) - now)}${onWay.length > 1 ? `, the last in ${countdown((last.arrivesAt ?? now) - now)}` : ""}.`
    : undefined;
  out.push({
    id: CALL_REGIMENT_ACTION,
    label: "Call Regiment",
    cost: nearest
      ? `${waiting.length} waiting · ${minutes(marchMs(nearest, tile))}${onWay.length > 0 ? ` · ${onWay.length} on the way` : nextReady ? ` · next in ${nextReady}` : ""}`
      : onWayText ?? (nextReady ? `Ready in ${nextReady}` : "None waiting"),
    detail: [
      onWayDetail,
      nearest
        ? `Send the nearest waiting regiment, from (${nearest.homeX}, ${nearest.homeY}): ${regimentStrengthText(nearest)}, arrives in ${minutes(marchMs(nearest, tile))}.`
        : nextReady ? `Your next regiment finishes training in ${nextReady}. Call it here then.` : onWayDetail ? "" : "No regiment is waiting. Train one, then call it once it is ready."
    ].filter(Boolean).join(" "),
    flagMenu: true,
    ...(nearest ? { disabled: false } : { disabled: true, disabledReason: nextReady ? "Still training" : onWayDetail ? "None left to call" : "No regiment is waiting" })
  });
  if (waiting.length > 1) {
    const slowest = waiting[waiting.length - 1]!;
    out.push({
      id: CALL_ALL_REGIMENTS_ACTION,
      label: `Call All ${waiting.length}`,
      cost: `${waiting.length} regiments · last in ${minutes(marchMs(slowest, tile))}`,
      detail: `Send every waiting regiment to this flag. The last arrives in ${minutes(marchMs(slowest, tile))}.`,
      flagMenu: true,
      disabled: false
    });
  }
  const sendHome = sendWeakestHomeRow(tile.muster.regiments, (regiment) => regimentHomeLost(regiment, state));
  if (sendHome) out.push({ id: SEND_REGIMENT_HOME_ACTION, ...sendHome, flagMenu: true, disabled: false });
  return out;
};

/** Runs a regiment flag action on `flag`; false when `actionId` isn't one. */
export const dispatchRegimentFlagAction = (
  actionId: string,
  flag: Tile,
  deps: { state: FlagRegimentState; sendGameMessage: (payload: unknown) => boolean }
): boolean => {
  if (actionId === CALL_REGIMENT_ACTION || actionId === CALL_ALL_REGIMENTS_ACTION) {
    const waiting = waitingRegimentsFor(flag);
    for (const regiment of actionId === CALL_REGIMENT_ACTION ? waiting.slice(0, 1) : waiting) {
      deps.sendGameMessage({ type: "SEND_REGIMENT", regimentId: regiment.id, x: flag.x, y: flag.y });
    }
    return true;
  }
  if (actionId === SEND_REGIMENT_HOME_ACTION) {
    // The server reads SEND_REGIMENT naming a regiment already on this flag as "send it home".
    const weakest = weakestFlagRegiment(flag.muster?.regiments);
    if (weakest) deps.sendGameMessage({ type: "SEND_REGIMENT", regimentId: weakest.id, x: flag.x, y: flag.y });
    return true;
  }
  if (actionId === TRAIN_REGIMENT_FOR_FLAG_ACTION) {
    const home = nearestTrainHome(deps.state, flag);
    // Owner 2026-12-26: it marches to this flag by itself once trained.
    if (home) deps.sendGameMessage({ type: "TRAIN_REGIMENT", x: home.x, y: home.y, flagX: flag.x, flagY: flag.y });
    return true;
  }
  return false;
};
