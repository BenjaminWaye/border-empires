// Finding a town gives back a scout drone charge (owner decision 2026-11-30; the simulation decides,
// apps/simulation/src/scout-drone/scout-drone-town-refill.ts). SCOUT_CHARGE_GRANTED carries the charges after
// the grant, so the dock, the Explore pill and the AFC's "5/8" update at once, and a short notice says why:
// "+1 drone · Town found". Towns found close together add up in one notice ("+2 drones · 2 Towns found").
// The Explore pill flashes "+1" (syncScoutRefillPulse), and the landing report's Town chip says which of
// its towns paid: "+1 charge" (scoutReportPaidTowns, scoutRefillChargeLabel).
import { SCOUT_CHARGE_GRANTED_MESSAGE_TYPE, type ScoutDroneCharges } from "@border-empires/shared";
import type { FeedEntry } from "../client-types.js";

/** How long the notice stays up; a town found while it shows adds to it and restarts it. */
export const SCOUT_REFILL_NOTICE_MS = 4_000;
const NOTICE_ID = "scout-refill-notice";

/** How long the Explore pill's "+1" shows after a grant. */
export const SCOUT_REFILL_PULSE_MS = 1_400;
/** Paid towns kept for the landing report: long enough for any flight, never more than this many. */
const PAID_TOWN_TTL_MS = 30 * 60_000;
const PAID_TOWN_MAX = 32;
/** Slack for the local/server clock conversion when matching grants to the flight that just landed. */
const PAID_TOWN_CLOCK_SLACK_MS = 2_000;

export type ScoutRefillNotice = { count: number; at: number };
type Point = { x: number; y: number };

type RefillState = {
  scoutDroneCharges: ScoutDroneCharges | undefined;
  scoutRefillNotice: ScoutRefillNotice | undefined;
  scoutRefillPaidTowns: Map<string, number>;
};

export const createInitialScoutRefillState = () => ({
  /** The "+1 drone · Town found" notice while it shows (local clock). */
  scoutRefillNotice: undefined as ScoutRefillNotice | undefined,
  /** Towns that gave back a charge, "x,y" -> when (local clock), for the landing report's "+1 charge". Bounded. */
  scoutRefillPaidTowns: new Map<string, number>()
});

const notePaidTown = (paid: Map<string, number>, x: number, y: number, nowMs: number): void => {
  for (const [key, at] of paid) if (nowMs - at >= PAID_TOWN_TTL_MS) paid.delete(key);
  paid.set(`${x},${y}`, nowMs);
  while (paid.size > PAID_TOWN_MAX) paid.delete(paid.keys().next().value as string);
};

/** How many of `towns` (the landing report's, any repeats once) gave back a charge since `sinceMs` (the flight's launch). */
export const scoutReportPaidTowns = (paid: ReadonlyMap<string, number>, towns: readonly Point[], sinceMs: number): number => {
  const keys = new Set(towns.map((town) => `${town.x},${town.y}`));
  let n = 0;
  for (const key of keys) {
    const at = paid.get(key);
    if (at !== undefined && at >= sinceMs - PAID_TOWN_CLOCK_SLACK_MS) n += 1;
  }
  return n;
};

/** House copy for the Town chip: "+1 charge", "+2 charges". */
export const scoutRefillChargeLabel = (count: number): string => `+${count} charge${count === 1 ? "" : "s"}`;

/** House copy: labels and numbers only. */
export const scoutRefillNoticeText = (count: number): string =>
  count <= 1 ? "+1 drone · Town found" : `+${count} drones · ${count} Towns found`;

/** Applies SCOUT_CHARGE_GRANTED. True when `msg` was one (handled or ignored as malformed). */
export const handleScoutChargeGrantedMessage = (
  msg: Record<string, unknown>,
  state: RefillState,
  parseCharges: (value: unknown) => ScoutDroneCharges | undefined,
  pushEntry: (entry: FeedEntry) => void,
  nowMs: number
): boolean => {
  if (msg.type !== SCOUT_CHARGE_GRANTED_MESSAGE_TYPE) return false;
  const charges = parseCharges(msg.charges);
  if (!charges) return true;
  state.scoutDroneCharges = charges;
  const showing = state.scoutRefillNotice && nowMs - state.scoutRefillNotice.at < SCOUT_REFILL_NOTICE_MS ? state.scoutRefillNotice : undefined;
  state.scoutRefillNotice = { count: (showing?.count ?? 0) + 1, at: nowMs };
  const located = typeof msg.x === "number" && typeof msg.y === "number";
  if (located) notePaidTown(state.scoutRefillPaidTowns, msg.x as number, msg.y as number, nowMs);
  const at = located ? { focusX: msg.x as number, focusY: msg.y as number, actionLabel: "Show" } : {};
  pushEntry({ title: "Town found", text: "+1 drone", type: "info", severity: "success", at: nowMs, feedOnly: true, ...at });
  return true;
};

let hideTimer: ReturnType<typeof setTimeout> | undefined;

/** Draws the notice while it is fresh (call on every HUD render); `visible: false` keeps it off a covered map. */
export const renderScoutRefillNotice = (state: Pick<RefillState, "scoutRefillNotice">, nowMs: number, visible: boolean): void => {
  if (typeof document === "undefined") return;
  const notice = state.scoutRefillNotice;
  const left = notice ? SCOUT_REFILL_NOTICE_MS - (nowMs - notice.at) : 0;
  let el = document.getElementById(NOTICE_ID);
  if (!notice || left <= 0 || !visible) {
    if (el) el.style.display = "none";
    if (notice && left <= 0) state.scoutRefillNotice = undefined;
    return;
  }
  if (!el) {
    el = document.createElement("div");
    el.id = NOTICE_ID;
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  const text = scoutRefillNoticeText(notice.count);
  if (el.textContent !== text) el.textContent = text;
  el.style.display = "";
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    hideTimer = undefined;
    renderScoutRefillNotice(state, Date.now(), true);
  }, left);
};

const PULSE_CLASS = "sdp-gain";

/**
 * The Explore pill's "+1" (call on every pill render): one pulse per grant, keyed on the notice's time, so a
 * second town found while the first pulse shows restarts it. Gone once the pulse is over.
 */
export const syncScoutRefillPulse = (pill: HTMLElement, notice: ScoutRefillNotice | undefined, nowMs: number): void => {
  const fresh = notice && nowMs - notice.at < SCOUT_REFILL_PULSE_MS ? notice : undefined;
  let gain = pill.querySelector<HTMLElement>(`.${PULSE_CLASS}`);
  if (!fresh) {
    gain?.remove();
    return;
  }
  const key = String(fresh.at);
  if (gain?.dataset.at === key) return;
  gain?.remove();
  gain = document.createElement("span");
  gain.className = PULSE_CLASS;
  gain.dataset.at = key;
  gain.setAttribute("aria-hidden", "true");
  gain.textContent = "+1";
  pill.appendChild(gain);
};
