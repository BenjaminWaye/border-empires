// Finding a town gives back a scout drone charge (owner decision 2026-11-30; the simulation decides,
// apps/simulation/src/scout-drone/scout-drone-town-refill.ts). SCOUT_CHARGE_GRANTED carries the charges after
// the grant, so the dock, the Explore pill and the AFC's "5/8" update at once, and a short notice says why:
// "+1 drone · Town found". Towns found close together add up in one notice ("+2 drones · 2 Towns found").
import { SCOUT_CHARGE_GRANTED_MESSAGE_TYPE, type ScoutDroneCharges } from "@border-empires/shared";
import type { FeedEntry } from "../client-types.js";

/** How long the notice stays up; a town found while it shows adds to it and restarts it. */
export const SCOUT_REFILL_NOTICE_MS = 4_000;
const NOTICE_ID = "scout-refill-notice";

export type ScoutRefillNotice = { count: number; at: number };

type RefillState = { scoutDroneCharges: ScoutDroneCharges | undefined; scoutRefillNotice: ScoutRefillNotice | undefined };

export const createInitialScoutRefillState = () => ({
  /** The "+1 drone · Town found" notice while it shows (local clock). */
  scoutRefillNotice: undefined as ScoutRefillNotice | undefined
});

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
  const at = typeof msg.x === "number" && typeof msg.y === "number" ? { focusX: msg.x, focusY: msg.y, actionLabel: "Show" } : {};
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
