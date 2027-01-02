// Left-hand tracker for the new HUD: your development slots (and what fills them), what needs a
// decision, your muster flags, and everything on a timer. Rows carry tile coordinates; clicking one centres
// the map there (wired by the controller).

import { musterOrderName } from "../client-muster-orders/client-muster-order-name.js";
import { musterFillGoal, musterFillText, musterHeldByOrders, musterStatusText, type ManpowerPanelMusterFlag } from "../client-side-panel-html/client-side-panel-html.js";
import type { DevelopmentSlotOccupant } from "../client-development-panel/client-development-html.js";
import { DEV_SLOTS_HINT } from "./client-hud-v2-hints.js";
import { nextStepsHtml, type NextStep } from "./client-hud-v2-next-step.js";
import { hudExplainAttr } from "../client-hud-explain/client-hud-explain.js";
import { foodShortageHtml, type FoodShortage } from "./client-hud-v2-food-shortage.js";
import { regimentsComing, regimentsOnTheWayNote, waitingRegimentsFor } from "../client-regiments/client-regiments-flag-actions.js";
import { waitingAttackNote, type WaitingAttack } from "../client-regiments/client-regiments-waiting-attack-note.js";
import { EXPOSED_FLAG_NOTE } from "../client-regiments/client-regiments-flag-exposed.js";
import { emptyFlagNote } from "../client-regiments/client-regiments-empty-flag.js";
import { regimentsAreUnpaid } from "../client-regiments/client-regiments-state.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { regimentCountText, regimentFlagStatus } from "../client-regiments/client-regiments-flag-text.js";
import { regimentBarsHtml } from "../client-regiments/client-regiments-roster.js";

/** A flag with no regiments says so in its own warning line (owner 2026-12-23). */
const emptyFlagRow = (flag: { x: number; y: number; amount: number; exposed?: true }): string => {
  const note = [emptyFlagNote(flag), flag.exposed ? EXPOSED_FLAG_NOTE : ""].filter(Boolean).join(" ");
  return note ? `<span class="hud-v2-tracker-sub hud-v2-tracker-warn">${esc(note)}</span>` : "";
};
import { regimentNeedText } from "@border-empires/shared";
import type { TrackerWaypoint } from "./client-hud-v2-waypoint-status.js";

export type TrackerNeed = { kind: "afc" | "flag"; title: string; sub: string; x?: number; y?: number; opens?: "regiments" };

export type TrackerInput = {
  /** Development slots in use (builds, garrisons) out of the limit. */
  buildSlots: { busy: number; limit: number };
  afcReady: number;
  flags: ManpowerPanelMusterFlag[];
  flagCap: number;
  /** Attacks waiting on a flag for regiments (state.pendingMusterAttacks): the flag's row names their target. */
  waitingAttacks?: ReadonlyArray<WaitingAttack>;
  /** The row that opens the Regiments screen (client-hud-v2-regiments.ts); "" while regiments are off. */
  regimentsRow?: string;
  /** The player's manpower cap: the most any flag can ever be expanded to hold. */
  manpowerCap: number;
  building: DevelopmentSlotOccupant[];
  /** Settles and builds waiting for a free slot, in order. */
  queue: Array<{ label: string; x: number; y: number }>;
  /** The Dev slots section is expanded in place (the player can fold it away). */
  slotsOpen: boolean;
  /** A build or garrison just took a slot or joined the queue: Dev slots pulses (see createSlotPulse). */
  slotsPulse?: boolean;
  /**
   * Queued Expand To targets (state.waypoint, held by the server across sessions). Each one keeps spending
   * manpower as it claims its way there, so they're listed with a Cancel all: the 2026-11-14 playtest found
   * marches queued hours earlier still draining manpower with nothing on the HUD.
   */
  waypoints: TrackerWaypoint[];
  /** battle: an attack (opens the battle screen); otherwise a frontier expansion still landing. */
  capture?: { x: number; y: number; resolvesAt: number; battle: boolean } | undefined;
  /** What to do while the slots sit idle (client-hud-v2-next-step.ts); empty while anything builds. */
  nextSteps?: readonly NextStep[];
  /** FOOD demand above supply: a "Short N FOOD" header in Next step, unfolding into the fixes. */
  food?: FoodShortage | undefined;
  /** The FOOD fixes are unfolded under their header. */
  foodOpen?: boolean;
  nowMs: number;
};

/** An attack (opens the battle screen) rather than a frontier expansion still landing. */
export const captureIsBattle = (capture: { actionType?: "EXPAND" | "ATTACK"; combatSnapshot?: unknown }): boolean =>
  capture.actionType === "ATTACK" || Boolean(capture.combatSnapshot);

/** Caps each group so a busy empire never pushes the tracker off screen. */
export const TRACKER_GROUP_CAP = 4;


const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const formatRemaining = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
};

export const trackerNeeds = (input: Pick<TrackerInput, "afcReady" | "flags" | "manpowerCap">): TrackerNeed[] => {
  const needs: TrackerNeed[] = [];
  const awaiting: TrackerNeed[] = [];
  // The Regiments page lists what one idle army can be sent at, with its odds: "a button for the next target" (six-player
  // playtest 2027-01-01, pt-warlord). With several waiting, each row shows its own flag.
  const idleArmies = input.flags.filter((flag) => flag.mode === "HOLD" && flag.awaitingOrders && flag.regiments?.length).length;
  if (input.afcReady > 0) needs.push({ kind: "afc", title: "AFC upgrade ready", sub: "" });
  for (const flag of input.flags) {
    // A flag saving up (insufficientManpower) keeps filling from the pool, and a fighting flag is busy: neither needs you.
    const at = { x: flag.x, y: flag.y };
    if (flag.mode === "HOLD" && flag.marchStopped) {
      needs.push({ kind: "flag", title: `Flag (${flag.x}, ${flag.y}) march stopped`, sub: `No land route to (${flag.marchStopped.x}, ${flag.marchStopped.y})`, ...at });
      continue;
    }
    // Done with its orders but still drawing from the pool: it needs new orders or Clear.
    // Listed after the other flag rows (below), so a stalled flag isn't pushed out of the capped group.
    if (flag.mode === "HOLD" && flag.awaitingOrders) {
      const reached = flag.awaitingOrders.x !== undefined && flag.awaitingOrders.y !== undefined ? `Took (${flag.awaitingOrders.x}, ${flag.awaitingOrders.y}) · ` : "";
      const nextTarget = idleArmies === 1 && Boolean(flag.regiments?.length) && flagsFillFromRegimentsOnly();
      awaiting.push({ kind: "flag", title: `Flag (${flag.x}, ${flag.y}) awaiting orders`, sub: nextTarget ? `${reached}${flag.noTargets ? `No enemy in reach. ${flag.rival ? `Nearest: ${flag.rival}` : "Scout, or send them home"}` : "Pick the next target"}` : `${reached}New orders or Clear`, ...at, ...(nextTarget ? { opens: "regiments" as const } : {}) });
      continue;
    }
    // A Hold the border flag fights on its own, so it can stall like an advancing one, but with nothing
    // to retake it is simply on watch (it never finishes), not stalled.
    if ((flag.mode === "HOLD" && flag.focus !== "BORDER") || flag.inFlight) continue;
    if (flag.focus === "BORDER" && flag.noTargetInRange && flag.unfundableTarget === undefined) continue;
    if (flag.insufficientManpower && regimentsAreUnpaid()) {
      needs.push({ kind: "flag", title: `Flag (${flag.x}, ${flag.y}) stopped`, sub: "Out of Coin for regiments", ...at });
      continue;
    }
    const required = flag.unfundableTarget?.required;
    if (required !== undefined) {
      // Below the manpower cap: a flag on standing orders grows itself (2026-12-08), so only the spending
      // limit set in its Orders holds it back; any other flag needs Grow Flag.
      needs.push(required > input.manpowerCap
        ? { kind: "flag", title: `Flag (${flag.x}, ${flag.y}) stalled`, sub: `Target needs ${Math.ceil(required)}, over manpower cap`, ...at }
        : musterHeldByOrders(flag)
        ? { kind: "flag", title: `Flag (${flag.x}, ${flag.y}) over its spending limit`, sub: `Target needs ${Math.ceil(required)} · raise it in Orders`, ...at }
        : { kind: "flag", title: `Flag (${flag.x}, ${flag.y}) needs higher capacity`, sub: `Target needs ${Math.ceil(required)} · Grow Flag`, ...at });
    } else if (flag.insufficientManpower && flag.regimentWait) {
      // Regiments on: a flag never fills from the pool, so one waiting on regiments needs you to call them, unless
      // enough are already coming (six-player playtest 2026-12-29: four players opened the flag to find nothing to do).
      if ((flag.regiments?.length ?? 0) + regimentsComing(flag) >= flag.regimentWait.regiments) continue;
      // With none at home, "Call Regiment" led to a grey button: "No regiment is waiting" (round 20, pt-predator).
      needs.push({ kind: "flag", title: `Flag (${flag.x}, ${flag.y}) waiting for regiments`, sub: `Needs ${regimentNeedText(flag.regimentWait, flag.regiments?.length)} · ${waitingRegimentsFor(flag).length > 0 ? "Call" : "Train"} Regiment`, ...at });
    } else if (flag.routeBlockedBy) {
      needs.push({ kind: "flag", title: `Flag (${flag.x}, ${flag.y}) stopped`, sub: "Another House's land in the way", ...at });
    } else if (flag.noTargetInRange && flag.mode !== "MARCH") {
      // A march reports this for a few seconds between steps; one that can't go on stops (marchStopped) or names what blocks it.
      needs.push({ kind: "flag", title: `Flag (${flag.x}, ${flag.y}) stalled`, sub: flag.focus === "TOWNS" ? "No enemy town in range" : "No target in range", ...at });
    }
  }
  return [...needs, ...awaiting];
};

const focusAttrs = (x?: number, y?: number): string =>
  x === undefined || y === undefined ? "" : ` data-hud-v2-focus-x="${x}" data-hud-v2-focus-y="${y}"`;

/** Always-visible slot pips: filled for busy, open for free; free slots are called out since they are idle capacity. The row folds the slot list open and closed. */
export const buildSlotsHtml = (slots: TrackerInput["buildSlots"], open: boolean, pulse = false): string => {
  const limit = Math.max(0, slots.limit);
  const busy = Math.min(limit, Math.max(0, slots.busy));
  const free = limit - busy;
  const pips = Array.from({ length: limit }, (_, i) => `<span class="hud-v2-slot-pip${i < busy ? " hud-v2-slot-busy" : ""}"></span>`).join("");
  return `<button type="button" class="hud-v2-slots${free > 0 ? " hud-v2-slots-free" : ""}${pulse ? " hud-v2-slots-pulse" : ""}" data-hud-v2-slots-toggle${hudExplainAttr("dev")} aria-expanded="${open}" aria-label="Development slots ${busy} of ${limit} in use" title="${DEV_SLOTS_HINT}"><span class="hud-v2-slots-label">Dev slots</span><span class="hud-v2-slot-pips" aria-hidden="true">${pips}</span><span class="hud-v2-slots-count">${busy}/${limit}${free > 0 ? ` · ${free} free` : ""}</span><span class="hud-v2-slots-fold" aria-hidden="true">${open ? "▾" : "▸"}</span></button>`;
};

const SLOT_PULSE_MS = 2_000;

/**
 * Pulses Dev slots for a moment when the slots in use or the queue grow (pressing Place, Garrison), so a
 * press shows it took a slot even with the Place panel closed. Freed slots don't pulse.
 */
export const createSlotPulse = () => {
  let previous: number | undefined;
  let until = 0;
  return (busy: number, queued: number, nowMs: number): boolean => {
    const taken = busy + queued;
    if (previous !== undefined && taken > previous) until = nowMs + SLOT_PULSE_MS;
    previous = taken;
    return nowMs < until;
  };
};

/** Folds the Dev slots list on a click of its row. The caller repaints the tracker at once: its own refresh runs only once a second. */
export const handleSlotsToggle = (target: Element, fold: { open: boolean }, repaint: () => void): boolean => {
  if (!target.closest("[data-hud-v2-slots-toggle]")) return false;
  fold.open = !fold.open;
  repaint();
  return true;
};

/** Counts each slot's timer down by the time since the last tile scan; a paused build's timer stays frozen. */
export const tickSlots = (building: DevelopmentSlotOccupant[], elapsedMs: number): DevelopmentSlotOccupant[] =>
  building.map((b) => (b.paused ? b : { ...b, remainingMs: Math.max(0, b.remainingMs - elapsedMs) }));

/** What fills each slot (with its progress) and what waits for one, right under the pips. Queue labels mostly carry their own "at (x, y)", so the coordinates are added only when they don't. */
export const slotListHtml = (input: Pick<TrackerInput, "building" | "queue">): string => {
  const busy = input.building.map((b) => {
    const pct = b.totalMs > 0 ? Math.min(100, Math.max(0, Math.round((1 - b.remainingMs / b.totalMs) * 100))) : 0;
    return `<button type="button" class="hud-v2-tracker-row hud-v2-slot-row"${focusAttrs(b.x, b.y)}><span class="hud-v2-tracker-title">${esc(b.label)} <span class="hud-v2-tracker-at">(${b.x}, ${b.y})</span><span class="hud-v2-tracker-time">${formatRemaining(b.remainingMs)}</span></span><span class="hud-v2-tracker-bar"><span style="width:${pct}%"></span></span></button>`;
  });
  const waiting = input.queue.slice(0, TRACKER_GROUP_CAP).map((q, i) =>
    `<button type="button" class="hud-v2-tracker-row hud-v2-slot-row hud-v2-slot-waiting"${focusAttrs(q.x, q.y)}><span class="hud-v2-tracker-title">${i === 0 ? "Next" : `#${i + 1}`} · ${esc(q.label)}${q.label.includes(`(${q.x}, ${q.y})`) ? "" : ` <span class="hud-v2-tracker-at">(${q.x}, ${q.y})</span>`}</span></button>`);
  const more = input.queue.length - TRACKER_GROUP_CAP;
  return `<div class="hud-v2-slot-list">${busy.join("")}${waiting.join("")}${more > 0 ? `<div class="hud-v2-tracker-more">+${more} waiting</div>` : ""}</div>`;
};

const capped = <T>(items: T[], render: (item: T) => string): string => {
  const shown = items.slice(0, TRACKER_GROUP_CAP).map(render).join("");
  const rest = items.length - TRACKER_GROUP_CAP;
  return rest > 0 ? `${shown}<div class="hud-v2-tracker-more">+${rest} more</div>` : shown;
};

/** Queued Expand To targets: each row centres its target; Cancel all clears the queue (and the server's copy). */
export const waypointsHtml = (waypoints: TrackerInput["waypoints"]): string => {
  const head = `<div class="hud-v2-tracker-head"><span>Queued expansions · ${waypoints.length}</span><button type="button" class="hud-v2-tracker-cancel" data-hud-v2-cancel-waypoints>Cancel all</button></div>`;
  return head + capped(waypoints, (w) =>
    `<button type="button" class="hud-v2-tracker-row"${focusAttrs(w.x, w.y)}><span class="hud-v2-tracker-title">→ (${w.x}, ${w.y})</span><span class="hud-v2-tracker-sub${w.waiting ? " hud-v2-tracker-warn" : ""}">${w.status}</span></button>`);
};

/** `slotsHint`: the phone's unfolded tracker (opened by a tap) explains Dev slots; the always-visible desktop tracker keeps it to the hover title. */
export const trackerHtml = (input: TrackerInput, slotsHint = false): string => {
  const needs = trackerNeeds(input);
  const parts: string[] = [];
  // First, so nothing that comes and goes above it moves it from under a finger (playtest 2026-12-29: two taps on it hit a garrison).
  if (input.regimentsRow) parts.push(input.regimentsRow);
  // Needs you leads, so an unfolded slot list can never push it below the tracker's scroll fold.
  if (needs.length > 0) {
    parts.push(`<div class="hud-v2-tracker-head hud-v2-tracker-head-needs"><span>Needs you · ${needs.length}</span></div>`);
    parts.push(capped(needs, (n) => {
      const screen = n.kind === "afc" ? "afc" : n.opens;
      const open = screen ? ` data-hud-v2-open="${screen}"` : focusAttrs(n.x, n.y);
      return `<button type="button" class="hud-v2-tracker-row hud-v2-need-${n.kind}"${open}><span class="hud-v2-tracker-title">${esc(n.title)}</span>${n.sub ? `<span class="hud-v2-tracker-sub">${esc(n.sub)}</span>` : ""}</button>`;
    }));
  }
  parts.push(buildSlotsHtml(input.buildSlots, input.slotsOpen, input.slotsPulse));
  if (slotsHint) parts.push(`<div class="hud-v2-tracker-sub hud-v2-slots-hint">${DEV_SLOTS_HINT}</div>`);
  if (input.slotsOpen && (input.building.length > 0 || input.queue.length > 0)) parts.push(slotListHtml(input));
  if (needs.length === 0) parts.push(nextStepsHtml(input.nextSteps ?? [], input.food ? foodShortageHtml(input.food, Boolean(input.foodOpen)) : ""));
  if (input.flags.length > 0) {
    parts.push(`<div class="hud-v2-tracker-head"><span>Flags · ${input.flags.length}</span></div>`);
    parts.push(capped(input.flags, (f) => {
      // Each flag's own cap (Expand Capacity raises it), or a MARCH's strike commitment: the Manpower panel's figure.
      const cap = f.cap ?? input.flagCap;
      const goal = musterFillGoal({ cap, strike: f.strike }) ?? cap;
      const pct = goal > 0 ? Math.min(100, Math.round((f.amount / goal) * 100)) : 0;
      // With regiments on, a flag holds regiments, not pool manpower: count them, show their strength, and drop
      // the fill bar, which has nothing to fill toward (owner 2026-12-25: "Change it too").
      const regiments = flagsFillFromRegimentsOnly();
      const amt = regiments ? regimentCountText(f.regiments) : musterFillText({ amount: f.amount, cap, strike: f.strike });
      const sub = regiments ? regimentFlagStatus(musterStatusText(f, input.nowMs), f.regiments, [regimentsOnTheWayNote(f), waitingAttackNote(input.waitingAttacks ?? [], f)].filter(Boolean).join(" ")) : musterStatusText(f, input.nowMs);
      const bar = regiments ? regimentBarsHtml(f.regiments) : `<span class="hud-v2-tracker-bar"><span style="width:${pct}%"></span></span>`;
      return `<button type="button" class="hud-v2-tracker-row"${focusAttrs(f.x, f.y)}><span class="hud-v2-tracker-title">⚑ (${f.x}, ${f.y}) · <b>${esc(f.order ?? musterOrderName(f.mode, f.focus))}</b><span class="hud-v2-tracker-amt">${esc(amt)}</span></span>${bar}${sub ? `<span class="hud-v2-tracker-sub">${esc(sub)}</span>` : ""}${emptyFlagRow(f)}</button>`;
    }));
  }
  if (input.waypoints.length > 0) parts.push(waypointsHtml(input.waypoints));
  // Builds and garrisons are listed under Dev slots; this group is the attack or expansion still landing.
  const timed: Array<{ label: string; ms: number; x: number; y: number; open?: string }> = [];
  if (input.capture) {
    const c = input.capture;
    timed.unshift({ label: `${c.battle ? "Battle at" : "Expanding to"} (${c.x}, ${c.y})`, ms: c.resolvesAt - input.nowMs, x: c.x, y: c.y, ...(c.battle ? { open: "battle" } : {}) });
  }
  if (timed.length > 0) {
    parts.push(`<div class="hud-v2-tracker-head"><span>In progress</span></div>`);
    parts.push(capped(timed, (t) => `<button type="button" class="hud-v2-tracker-row hud-v2-tracker-timed"${t.open ? ` data-hud-v2-open="${t.open}"` : focusAttrs(t.x, t.y)}><span class="hud-v2-tracker-title">${esc(t.label)}</span><span class="hud-v2-tracker-time">${formatRemaining(t.ms)}</span></button>`));
  }
  return parts.join("");
};
