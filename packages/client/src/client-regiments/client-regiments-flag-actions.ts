// A muster flag's regiment controls (owner 2026-12-23: with flags filling only from regiments, the flag had no way
// to get them -- "no option to build more regiments in nearby towns or AFC"). On your own flag while regiments are
// on: Call Regiment sends the nearest waiting regiment, Call All sends every waiting one, and Train Regiment queues
// one at the nearest town or AFC with room (it still has to be called once trained). Each sends the same command the
// Regiments card and the Build list do (SEND_REGIMENT, TRAIN_REGIMENT); nothing changes locally until the server's
// REGIMENTS push.
import { REGIMENT_SIZE, regimentHomeAt, regimentMarchMs, regimentsAtTown, type RegimentState } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { clientRegiments } from "./client-regiments-state.js";

export const CALL_REGIMENT_ACTION = "muster_call_regiment" as const;
export const CALL_ALL_REGIMENTS_ACTION = "muster_call_all_regiments" as const;
export const TRAIN_REGIMENT_FOR_FLAG_ACTION = "muster_train_regiment" as const;

type FlagRegimentState = Pick<ClientState, "me" | "tiles" | "manpower">;

const minutes = (ms: number): string => `${Math.max(1, Math.round(ms / 60_000))} min`;
const marchMs = (regiment: RegimentState, flag: Tile): number => regimentMarchMs(regiment.homeX, regiment.homeY, flag.x, flag.y);

/** Your waiting regiments, nearest to `flag` first. */
export const waitingRegimentsFor = (flag: Tile): RegimentState[] =>
  (clientRegiments()?.regiments ?? []).filter((regiment) => regiment.status === "STATIONED").sort((a, b) => marchMs(a, flag) - marchMs(b, flag));

type TrainHome = { x: number; y: number; label: string };

/** The nearest town or AFC of yours that can train one more regiment now; undefined when none has room. */
export const nearestTrainHome = (state: FlagRegimentState, flag: Tile): TrainHome | undefined => {
  const regiments = clientRegiments()?.regiments ?? [];
  let best: (TrainHome & { distance: number }) | undefined;
  for (const tile of state.tiles.values()) {
    const home = regimentHomeAt(tile, state.me);
    if (!home || !home.active || regimentsAtTown(regiments, tile.x, tile.y).length >= home.capacity) continue;
    const distance = Math.max(Math.abs(tile.x - flag.x), Math.abs(tile.y - flag.y));
    if (best && best.distance <= distance) continue;
    best = { x: tile.x, y: tile.y, label: home.kind === "afc" ? "AFC" : (tile.town?.name ?? "town"), distance };
  }
  return best;
};

/** The flag menu's regiment rows for your own flag; none for anyone else's flag or while regiments are off. */
export const regimentFlagActions = (tile: Tile, state: FlagRegimentState): TileActionDef[] => {
  if (!clientRegiments() || !tile.muster || tile.muster.ownerId !== state.me) return [];
  const out: TileActionDef[] = [];
  const waiting = waitingRegimentsFor(tile);
  const nearest = waiting[0];
  out.push({
    id: CALL_REGIMENT_ACTION,
    label: "Call Regiment",
    cost: nearest ? `${waiting.length} waiting · ${minutes(marchMs(nearest, tile))}` : "None waiting",
    detail: nearest
      ? `Send the nearest waiting regiment, from (${nearest.homeX}, ${nearest.homeY}): ${nearest.size} manpower, arrives in ${minutes(marchMs(nearest, tile))}.`
      : "No regiment is waiting. Train one, then call it once it is ready.",
    flagMenu: true,
    ...(nearest ? { disabled: false } : { disabled: true, disabledReason: "No regiment is waiting" })
  });
  if (waiting.length > 1) {
    const slowest = waiting[waiting.length - 1]!;
    out.push({
      id: CALL_ALL_REGIMENTS_ACTION,
      label: `Call All ${waiting.length}`,
      cost: `${waiting.length * REGIMENT_SIZE} MP · last in ${minutes(marchMs(slowest, tile))}`,
      detail: `Send every waiting regiment to this flag. The last arrives in ${minutes(marchMs(slowest, tile))}.`,
      flagMenu: true,
      disabled: false
    });
  }
  const home = nearestTrainHome(state, tile);
  const why = !home ? "Your towns and AFCs are full" : (state.manpower ?? 0) < REGIMENT_SIZE ? `Needs ${REGIMENT_SIZE} manpower` : "";
  out.push({
    id: TRAIN_REGIMENT_FOR_FLAG_ACTION,
    label: "Train Regiment",
    cost: home ? `${REGIMENT_SIZE} MP · at ${home.label}` : `${REGIMENT_SIZE} MP`,
    detail: home
      ? `Train one at ${home.label} (${home.x}, ${home.y}), the nearest with room. Orders queue; call it here once it is ready.`
      : "Every town and AFC of yours holds as many regiments as it can.",
    flagMenu: true,
    ...(home ? { targetKey: `${home.x},${home.y}` } : {}),
    ...(why ? { disabled: true, disabledReason: why } : { disabled: false })
  });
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
  if (actionId === TRAIN_REGIMENT_FOR_FLAG_ACTION) {
    const home = nearestTrainHome(deps.state, flag);
    if (home) deps.sendGameMessage({ type: "TRAIN_REGIMENT", x: home.x, y: home.y });
    return true;
  }
  return false;
};
