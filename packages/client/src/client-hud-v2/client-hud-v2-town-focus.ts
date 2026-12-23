// The town screen's Town focus card (docs/town-focus-plan.md). Closed, it is one
// line: the active focus and what it does. Opened, it shows one row of four focus
// buttons (icon, name and what each gives), then one detail strip with this
// town's Coin per day, MP per refill and time to its next tier under the focus
// being looked at, against Balanced. The strip shows the active focus, and
// switches to any button the pointer is over (CSS :has), so comparing costs no
// clicks. Changing every town at once lives on the Towns list, not here.
import type { TownFocus } from "@border-empires/shared";
import { townFocusDuration, townFocusName, type TownFocusCard, type TownFocusOption, type TownFocusStat } from "../client-town-focus/client-town-focus.js";

export type TownFocusCardExtras = {
  /** Manpower per refill the player's town focuses add or remove in total (the breakdown's "Town focus" line). */
  empireManpowerPerRefill?: number;
  /** Coin per day the player's town focuses add or remove in total. */
  empireCoinPerDay?: number;
  /** The focus the player just picked on this town, for a short confirmation flash. */
  flash?: TownFocus;
  /** The focus the player picked to preview on this town; Confirm makes it the town's focus. */
  selected?: TownFocus;
  /** How each town is set, for the empire line's tooltip: "Vellmar Reach: Levy · Kest: Growth · 2 more Balanced". */
  breakdown?: string;
};

/** Countdown to a refill, to the minute: "37m", "1h 37m". Longer spans use the card's coarser format. */
const until = (ms: number): string => {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  if (minutes >= 24 * 60) return townFocusDuration(minutes);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`;
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// 16px line icons: scales, sprout, helmet, coin.
const ICONS: Readonly<Record<TownFocus, string>> = {
  BALANCED: '<path d="M8 2v12M4 14h8M3 5h10M3 5 1 9h4L3 5Zm10 0-2 4h4l-2-4Z"/>',
  GROWTH: '<path d="M8 14V7m0 0C8 4 6 2.5 3 2.5 3 5.5 5 7 8 7Zm0 2c0-3 2-4.5 5-4.5 0 3-2 4.5-5 4.5ZM4 14h8"/>',
  LEVY: '<path d="M3 9a5 5 0 0 1 10 0v2H3V9Zm0 2v2.5h3V11m7 0v2.5h-3V11M8 4V2"/>',
  COMMERCE: '<circle cx="8" cy="8" r="6"/><path d="M10 5.8C9.6 5.3 8.9 5 8 5c-1.2 0-2 .6-2 1.5S6.8 8 8 8s2 .5 2 1.5S9.2 11 8 11c-.9 0-1.6-.3-2-.8M8 3.8V5m0 6v1.2"/>'
};
const icon = (focus: TownFocus): string =>
  `<svg class="v2tf-ico" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${ICONS[focus]}</svg>`;

/** The focus's line icon, for other screens (the town list). */
export const townFocusIcon = icon;

const key = (focus: TownFocus): string => focus.toLowerCase();

/** The focus a card previews: the one picked, unless it is already the town's focus. */
const previewed = (card: TownFocusCard, extras: TownFocusCardExtras): TownFocus | undefined =>
  extras.selected && extras.selected !== card.active ? extras.selected : undefined;

const optionButton = (option: TownFocusOption, card: TownFocusCard, extras: TownFocusCardExtras): string => {
  const picked = previewed(card, extras) === option.focus;
  const title = `${option.tagline}. ${option.rule}.${option.state === "idle" ? ` Tap to preview${card.lockedInMs > 0 ? "; this town is locked until your next refill" : ", then Confirm to switch"}.` : ""}`;
  const state = option.state === "active" ? "Active" : picked ? "Preview" : "";
  return `<button type="button" class="v2tf-opt v2tf-${option.state}${picked ? " v2tf-picked" : ""} v2tf-f-${key(option.focus)}${extras.flash === option.focus ? " v2tf-flash" : ""}" data-v2-town-focus="${option.focus}" aria-pressed="${option.state !== "idle" || picked}" title="${esc(title)}">
      ${state ? `<span class="v2tf-state">${state}</span>` : ""}<span class="v2tf-title">${icon(option.focus)}<span class="v2tf-name">${esc(option.name)}</span></span>
      <span class="v2tf-gain${card.growthPaused && option.focus === "GROWTH" ? " v2tf-gain-paused" : ""}">${esc(option.tradeLine)}</span>
      <span class="v2tf-cost">${option.costLine.split(" · ").filter(Boolean).map((part) => `<span>${esc(part)}</span>`).join("")}</span>
      ${option.costShort ? `<span class="v2tf-cost-short">${esc(option.costShort)}</span>` : ""}
    </button>`;
};

/** A figure with its unit, and its change against Balanced with the same unit ("−12/refill"), so a change never reads as a one-off cost. */
const cell = (label: string, unit: string, s: TownFocusStat): string =>
  `<span class="v2tf-cell"${s.detail ? ` title="${esc(s.detail)}"` : ""}><span class="v2tf-k">${label}</span><span class="v2tf-v">${esc(s.value)}<small>${unit}</small></span><span class="v2tf-d v2tf-${s.tone}">${s.delta ? `${esc(s.delta)}<small>${unit}</small>` : ""}</span></span>`;

/** One detail strip per option; CSS shows the hovered one, else the previewed, else the active. */
const detail = (option: TownFocusOption, card: TownFocusCard, extras: TownFocusCardExtras): string =>
  `<div class="v2tf-detail v2tf-detail-${key(option.focus)}${option.focus === (previewed(card, extras) ?? card.active) ? " v2tf-detail-default" : ""}">
      <span class="v2tf-detail-h">${option.state === "idle" ? `<span class="v2tf-preview">Preview</span>` : ""}<span class="v2tf-detail-name v2tf-f-${key(option.focus)}" title="${esc(option.tagline)}">${esc(option.name)}</span><span class="v2tf-rule">${esc(option.rule)}</span></span>
      ${cell("Coin", "/day", option.coin)}${cell("MP", "/refill", option.manpower)}${cell(`<span class="v2tf-k-long">${esc(card.growthLabel.replace(/^To /, ""))} in</span><span class="v2tf-k-short">${esc(card.growthLabel.replace(/^To /, ""))}</span>`, "", option.growth)}
    </div>`;

/** One signed figure, "+24" or "−9", coloured by sign; "±0" when it rounds to nothing. */
const figure = (value: number): string => {
  const rounded = Math.round(value);
  return rounded === 0 ? `<b class="v2tf-same">±0</b>` : `<b class="v2tf-${rounded > 0 ? "up" : "down"}">${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}</b>`;
};

/** The empire's MP and Coin if this town switched to `target`. */
const empireAfter = (card: TownFocusCard, extras: TownFocusCardExtras, target: TownFocusOption | undefined): { mp: number; coin: number } | undefined => {
  const active = card.options.find((o) => o.focus === card.active);
  if (!target || !active || target.focus === card.active) return undefined;
  return {
    mp: (extras.empireManpowerPerRefill ?? 0) + target.manpower.change - active.manpower.change,
    coin: (extras.empireCoinPerDay ?? 0) + target.coin.change - active.coin.change
  };
};

/**
 * One line for the whole empire against all Balanced: "All towns vs Balanced +24 MP · −9 Coin/day". While pointing
 * at another focus, it shows where each total would go ("+24 → +48").
 */
const empireLine = (card: TownFocusCard, extras: TownFocusCardExtras, target: TownFocusOption | undefined, preview: boolean): string => {
  const mpNow = extras.empireManpowerPerRefill ?? 0;
  const coinNow = extras.empireCoinPerDay ?? 0;
  const after = empireAfter(card, extras, target);
  const moves = (now: number, next: number | undefined): string => `${figure(now)}${next !== undefined && Math.round(next) !== Math.round(now) ? ` → ${figure(next)}` : ""}`;
  return `${preview ? `<span class="v2tf-preview">Preview</span> vs Balanced` : "All towns vs Balanced"} ${moves(mpNow, after?.mp)} MP/refill · ${moves(coinNow, after?.coin)} Coin/day`;
};

const empireText = (card: TownFocusCard, extras: TownFocusCardExtras): string => {
  const title = `Every town's focus added up, against every town on Balanced. While pointing at a focus, the arrow shows the total if this town switched.${extras.breakdown ? ` ${extras.breakdown}` : ""}`;
  const variants = card.options
    .filter((o) => o.state === "idle")
    .map((o) => `<span class="v2tf-empire-var v2tf-empire-${key(o.focus)}">${empireLine(card, extras, o, true)}</span>`).join("");
  const picked = card.options.find((o) => o.focus === previewed(card, extras));
  return `<span class="v2tf-empire" title="${esc(title)}"><span class="v2tf-empire-default">${empireLine(card, extras, picked, picked !== undefined)}</span>${variants}</span>`;
};

/**
 * Confirm for a previewed focus, or why the town cannot change: locked until the refill after its last change.
 * Confirm says how long the lock lasts ("Confirm Levy · locks 3h 58m"): players learned of the lock only after
 * confirming (owner, First-15 round 1).
 */
const confirmHtml = (card: TownFocusCard, extras: TownFocusCardExtras): string => {
  const picked = previewed(card, extras);
  if (card.lockedInMs > 0) return `<span class="v2tf-lock" title="A town's focus can change once per refill">Locked until next refill · <b>${esc(until(card.lockedInMs))}</b></span>`;
  if (!picked) return "";
  return `<button type="button" class="v2tf-confirm v2tf-f-${key(picked)}" data-v2-town-focus-confirm="${picked}" title="Switch to ${esc(townFocusName(picked))} within a minute. The focus then stays until your next refill, in ${esc(until(card.nextRefillInMs))}.">Confirm ${esc(townFocusName(picked))}<span class="v2tf-confirm-lock"> · locks ${esc(until(card.nextRefillInMs))}</span></button>`;
};

const statusLine = (card: TownFocusCard, extras: TownFocusCardExtras): string => {
  const text = card.growthEnded ? `A Worldbreaker Shot ended growth here for good${card.unfed ? ", and it is unfed: no Coin until it is fed" : "; Coin and MP still change"}.`
    : card.unfed ? `This town is unfed: it earns no Coin and does not grow until it is fed.`
    : card.growthPaused ? `Growth is paused here; Coin and MP still change.`
    : card.lockedInMs > 0 ? `Focus set for this refill${previewed(card, extras) ? "<br>Preview only" : ""}`
    : previewed(card, extras) ? `Confirm switches within a minute<br>and locks it until your next refill`
    : `Tap a focus to preview it<br>Confirm locks it until your next refill`;
  const empire = empireText(card, extras);
  return `<div class="v2tf-status"><span>${text}</span>${confirmHtml(card, extras)}</div>${empire ? `<div class="v2tf-empire-row">${empire}</div>` : ""}`;
};

/** Phones have no room for the empire line, so its MP total rides in the idle header (" · All towns +24 MP/refill"). */
const phoneEmpire = (card: TownFocusCard, extras: TownFocusCardExtras): string => {
  const mp = extras.empireManpowerPerRefill ?? 0;
  if (Math.round(mp) === 0) return "";
  return `<span class="v2tf-phone-only"> · All towns ${figure(mp)} MP/refill</span>`;
};

/** The closed card's one line: the active focus's icon and name, then what it changes (and the lock, if set). */
const summary = (card: TownFocusCard): string => {
  const active = card.options.find((o) => o.focus === card.active);
  const rule = card.unfed ? "Unfed: no Coin or growth" : active?.rule || "No change";
  const lock = card.lockedInMs > 0 ? `<span class="v2tf-current-lock" title="A town's focus can change once per refill">Locked · ${esc(until(card.lockedInMs))}</span>` : "";
  return `<summary class="v2tf-top v2tf-f-${key(card.active)}" title="Show every focus and what it would change here. Keys 1–4 preview a focus; ← and → step to the next town">
      <span class="v2tf-h">Town focus</span>
      <span class="v2tf-current">${icon(card.active)}<span class="v2tf-current-name">${esc(active?.name ?? "")}</span></span>
      ${lock}<span class="v2tf-chev" aria-hidden="true"></span>
      <span class="v2tf-current-rule${card.unfed ? " v2tf-down" : ""}">${esc(rule)}</span>
    </summary>`;
};

/** Collapsed by default; the town screen opens it when a focus is previewed (openTownFocusCard), and the player can close it again. */
export const townFocusCardHtml = (card: TownFocusCard | undefined, extras: TownFocusCardExtras = {}): string => {
  if (!card) return "";
  return `<details class="v2tf" data-v2-open="town-focus" role="group" aria-label="Town focus">
      ${summary(card)}
      <div class="v2tf-clock-row"><span class="v2tf-clock" title="Manpower each focus earns banks from the moment it starts and is paid at each refill.">Next refill <b>${esc(until(card.nextRefillInMs))}</b>${phoneEmpire(card, extras)}</span></div>
      <div class="v2tf-opts">${card.options.map((option) => optionButton(option, card, extras)).join("")}</div>
      <div class="v2tf-details">${card.options.map((option) => detail(option, card, extras)).join("")}</div>
      <div class="v2tf-phone-hint">${card.lockedInMs > 0 || previewed(card, extras) ? confirmHtml(card, extras) : "Tap to preview · Confirm locks until next refill"}</div>
      ${statusLine(card, extras)}
    </details>`;
};
