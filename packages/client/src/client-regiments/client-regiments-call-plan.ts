// How an attack or a march gets the regiments it takes (six-player playtest 2026-12-29: "Attack sends nobody"). For a
// flag and a number of regiments: how many stand there free, how many are bound for it, which waiting ones to call
// (nearest first), where to train the rest, when the last arrives and how many can't be raised. The sheets quote it,
// and a waiting attack sends it (client-regiments-parked-attack.ts).
import { REGIMENT_PLAYER_MAX, REGIMENT_SIZE, REGIMENT_TRAIN_MS, regimentHomeAt, regimentMarchMs, regimentQueueEnd, regimentsAtTown, type RegimentState } from "@border-empires/shared";
import type { EffortGoGate } from "../client-effort-confirm-sheet/client-effort-go-gate-section.js";
import { musterAvailableAt } from "../client-muster-transit/client-muster-transit.js";
import { serverClock } from "../client-server-clock/client-server-clock.js";
import type { ClientState } from "../client-state/client-state.js";
import { onTheWayTo, openTrainHomes, trainingFor, waitingRegimentsFor } from "./client-regiments-flag-actions.js";
import { ownFlagRegiments } from "./client-regiments-on-flag.js";
import { clientRegiments } from "./client-regiments-state.js";
import { regimentTimeLeft } from "./client-regiments-time.js";

export type RegimentCallState = Pick<ClientState, "me" | "tiles"> & Partial<Pick<ClientState, "manpower" | "musterTransitByCommand">>;
type Point = { x: number; y: number };

export type RegimentCallPlan = {
  need: number;
  /** On the flag and not promised to another attack. */
  here: number;
  /** Marching to the flag, or training for it. */
  bound: number;
  call: RegimentState[];
  /** In training for no flag yet: the flag calls them once they are done. */
  inTraining: number;
  /** One home per regiment to train, nearest first. */
  train: Point[];
  /** What nothing can raise now: homes full, or manpower short. */
  missing: number;
  shortOfManpower: boolean;
  /** A rival's open land: nobody fights back, so the card counts who walks. */
  open?: boolean;
  /** Until the last of them stands on the flag; 0 when enough are there. */
  readyInMs: number;
  /**
   * Until the last of all those on the way stands there, when more come than it takes: "the rest join in 20s" counted
   * three and two were over a minute off (round 19, pt-predator).
   */
  lastInMs?: number;
};

const NO_TRANSIT: ClientState["musterTransitByCommand"] = new Map();

/** `now` is server time. */
export const regimentCallPlan = (state: RegimentCallState, flag: Point, need: number, now = Date.now() + serverClock.offsetMs()): RegimentCallPlan => {
  const tile = state.tiles.get(`${flag.x},${flag.y}`);
  const here = tile?.muster?.ownerId === state.me ? Math.floor(musterAvailableAt({ musterTransitByCommand: state.musterTransitByCommand ?? NO_TRANSIT }, tile) / REGIMENT_SIZE) : 0;
  const march = (from: Point): number => regimentMarchMs(from.x, from.y, flag.x, flag.y);
  const boundEtas = [
    ...onTheWayTo(flag).map((r) => (r.arrivesAt ?? now) - now),
    ...trainingFor(flag).map((r) => (r.readyAt ?? now) - now + march({ x: r.homeX, y: r.homeY }))
  ].sort((a, b) => a - b);
  let short = Math.max(0, need - here);
  const etas = boundEtas.slice(0, short);
  short = Math.max(0, short - boundEtas.length);
  // Forts keep their guards, as the server's own supply does; a worn regiment goes only when no full one waits.
  const callable = short > 0 ? waitingRegimentsFor(flag).filter((r) => regimentHomeAt(state.tiles.get(`${r.homeX},${r.homeY}`), state.me)?.kind !== "fort") : [];
  const call = [...callable.filter((r) => r.size >= REGIMENT_SIZE), ...callable.filter((r) => r.size < REGIMENT_SIZE)].slice(0, short);
  etas.push(...call.map((r) => march({ x: r.homeX, y: r.homeY })));
  short -= call.length;
  // "Needs 6 regiments. You can raise 5", with six in the House, four of them in training (six-player playtest 2027-01-01, pt-warlord).
  const trainees = short > 0
    ? (clientRegiments()?.regiments ?? [])
        .filter((r) => r.status === "TRAINING" && r.forFlagX === undefined && regimentHomeAt(state.tiles.get(`${r.homeX},${r.homeY}`), state.me)?.kind !== "fort")
        .map((r) => (r.readyAt ?? now) - now + march({ x: r.homeX, y: r.homeY })).sort((a, b) => a - b).slice(0, short)
    : [];
  etas.push(...trainees);
  short -= trainees.length;
  const train: Point[] = [];
  let shortOfManpower = false;
  if (short > 0) {
    const all = clientRegiments()?.regiments ?? [];
    const houseRoom = REGIMENT_PLAYER_MAX - all.length - ownFlagRegiments(state).length;
    const payable = Math.floor((state.manpower ?? 0) / REGIMENT_SIZE);
    const wanted = Math.min(short, Math.max(0, houseRoom));
    let room = 0;
    for (const home of openTrainHomes(state, flag)) {
      if (home.kind === "fort") continue;
      const free = Math.min(home.room, wanted - room);
      const queueMs = regimentQueueEnd(regimentsAtTown(all, home.x, home.y), now) - now;
      for (let i = 0; i < free; i += 1) {
        room += 1;
        if (train.length >= payable) continue;
        train.push({ x: home.x, y: home.y });
        etas.push(queueMs + (i + 1) * REGIMENT_TRAIN_MS + march(home));
      }
      if (room >= wanted) break;
    }
    shortOfManpower = room > train.length;
    short -= train.length;
  }
  return { need, here, bound: boundEtas.length, call, inTraining: trainees.length, train, missing: short, shortOfManpower, readyInMs: Math.max(0, ...etas), lastInMs: Math.max(0, ...etas, ...boundEtas) };
};

const regimentsText = (count: number): string => `${count} regiment${count === 1 ? "" : "s"}`;

/** "2 of 3 regiments fight" (the whole flag walks along, so "Sends 4 of 5" and a marker of 5 read as a mistake: six-player playtest 2027-01-07, pt-predator), or "1 regiment on the flag, calls 1, trains 1 · at the flag in 1m 4s"; "" when they can't all be raised (the gate says it). */
export const regimentCallLine = (plan: RegimentCallPlan): string => {
  if (plan.open && plan.here >= plan.need) return `${regimentsText(plan.here)} march${plan.here === 1 ? "es" : ""}`;
  if (plan.here >= plan.need) return `${plan.need} of ${regimentsText(plan.here)} fight${plan.here === 1 ? "s" : ""}`;
  if (plan.missing > 0) return "";
  // The first number says what it counts ("Trains 3 · here in…": three what? — playtest 2026-12-29).
  // Those already on the flag come first, or it read as paying for all of them (six-player playtest 2026-12-31, pt-oldphone).
  const parts = [
    plan.here > 0 ? `${regimentsText(plan.here)} on the flag` : "",
    plan.bound > 0 ? `${plan.here > 0 ? plan.bound : regimentsText(plan.bound)} on the way` : "",
    plan.call.length > 0 ? `calls ${plan.here + plan.bound > 0 ? plan.call.length : regimentsText(plan.call.length)}` : "",
    plan.inTraining > 0 ? `${plan.here + plan.bound + plan.call.length > 0 ? `plus ${plan.inTraining}` : regimentsText(plan.inTraining)} in training` : "",
    plan.train.length > 0 ? `trains ${plan.here + plan.bound + plan.call.length + plan.inTraining > 0 ? plan.train.length : regimentsText(plan.train.length)} for ${(plan.train.length * REGIMENT_SIZE).toLocaleString("en-US")} MP` : ""
  ].filter(Boolean).join(", ");
  // With some on the flag already, the army sets off and the rest catch up: "at the flag in 2m 12s" under "Reaches … in ~2 min"
  // left it open whether it waits (six-player playtest 2027-01-03, pt-oldphone).
  return `${parts.charAt(0).toUpperCase()}${parts.slice(1)} · ${plan.here > 0 ? "the rest join in" : "at the flag in"} ${regimentTimeLeft(plan.lastInMs ?? plan.readyInMs)}`;
};

/** Holds Go when the regiments can't be raised: "Needs 4 regiments. You can raise 2." */
export const regimentCallGate = (plan: RegimentCallPlan): EffortGoGate | undefined =>
  plan.missing <= 0
    ? undefined
    : { reason: `Needs ${regimentsText(plan.need)}. You can raise ${plan.need - plan.missing}${plan.shortOfManpower ? ` (${REGIMENT_SIZE} MP each)` : ""}.` };
