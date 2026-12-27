// Bottom-right manpower orb for the new HUD. Manpower is a meter round the edge, in your empire colour, with a fainter
// stretch for the next batch; a plate at its foot has the figure and, on desktop, the next batch's size and time. The
// middle is open: the action button behind it (client-hud-v2-done.ts) says what to do next (owner 2026-12-26). While
// muster flags refill from the pool, "−N/min → flags" on the plate and an amber arc on the rim (manpower staged in
// flags) show where it is going (owner request 2026-11-27). The ring and plate open the manpower panel.

import type { ClientState } from "../client-state/client-state.js";
import "./client-hud-v2-orb.css";
import { MANPOWER_HINT } from "./client-hud-v2-hints.js";
import { hudExplainAttr } from "../client-hud-explain/client-hud-explain.js";
import { flagDrainLabel, flagDrainPerMin, flagStagedTotal } from "../client-muster-drain/client-muster-drain.js";
import type { ManpowerPanelMusterFlag } from "../client-side-panel-html/client-side-panel-html.js";
import { formatRefillCountdown, freshNextBatchAmount, nextBatchGain, nextManpowerRefillForPlayer } from "../client-manpower-gauge/client-manpower-refill.js";

export type OrbInput = {
  manpower: number;
  manpowerCap: number;
  nextRefillAt: number | undefined;
  /** Server-reported size of the next batch (already dropped once stale); clamped to the room left under the cap. */
  nextBatchAmount?: number | undefined;
  /** Paused (regen 0 and no batch coming) instead of a countdown to nothing. */
  regenPerMinute?: number | undefined;
  nowMs: number;
  color?: string | undefined;
  /** Manpower/min muster flags are drawing from the pool right now (client-muster-drain.ts). */
  flagDrainPerMin?: number | undefined;
  /** Manpower staged in muster flags, drawn as an arc on the rim. */
  flagStaged?: number | undefined;
};

/** Plain colour values only, since it goes into a style attribute. */
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([0-9.,%\s]+\))$/i;

/** Relative luminance of a #rgb / #rrggbb colour, or undefined for other formats. */
const hexLuminance = (color: string): number | undefined => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return undefined;
  const full = hex.length === 3 ? hex.replace(/./g, "$&$&") : hex;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * The meter is your empire's colour, lifted with white when dark so it shows against the dark track. Unknown colours
 * keep the gold.
 */
export const orbMeterStyle = (color: string | undefined): string => {
  const c = color?.trim();
  if (!c || !SAFE_COLOR.test(c)) return "";
  const lum = hexLuminance(c);
  const mix = lum === undefined || lum >= 0.2 ? c : `color-mix(in srgb, ${c} ${lum < 0.04 ? 50 : 72}%, #fff)`;
  return ` style="stroke: ${mix}"`;
};

/** Fill fraction, clamped to 0..1 so overflow manpower never draws outside the orb. */
export const orbFill = (manpower: number, cap: number): number =>
  manpower <= 0 ? 0 : cap > 0 ? Math.min(1, manpower / cap) : 1;

/** Next batch as it lands in the pool (never more than the room left under the cap), or undefined when unknown or empty. */
export const orbBatchAmount = (input: OrbInput): number | undefined => {
  if (input.nextBatchAmount === undefined) return undefined;
  const amount = Math.floor(nextBatchGain(input.manpower, input.manpowerCap, input.nextBatchAmount));
  return amount > 0 ? amount : undefined;
};

/** Orb input from client state; the batch amount is dropped once the refill it described has passed. */
export type OrbState = Pick<
  ClientState,
  "me" | "manpower" | "manpowerCap" | "manpowerRegenPerMinute" | "nextManpowerBatchAmount" | "nextManpowerBatchAmountAt"
>;

export const orbInputForState = (
  state: OrbState,
  nowMs: number,
  color: string | undefined,
  /** The tracker's latest flag scan; the orb never scans tiles itself. */
  flags: readonly Pick<ManpowerPanelMusterFlag, "amount" | "cap" | "refillPerMin">[] = []
): OrbInput => ({
  flagDrainPerMin: flagDrainPerMin(flags),
  flagStaged: flagStagedTotal(flags),
  manpower: state.manpower,
  manpowerCap: state.manpowerCap,
  nextRefillAt: nextManpowerRefillForPlayer(state.me, nowMs),
  nextBatchAmount: freshNextBatchAmount(state.me, state.nextManpowerBatchAmount, state.nextManpowerBatchAmountAt, nowMs),
  regenPerMinute: state.manpowerRegenPerMinute,
  nowMs,
  color
});

/**
 * 870, 2.6k, 12k: rounded down, so the orb never promises more reserve than you can spend while staying above the cap.
 */
export const formatReserveShort = (amount: number): string => {
  if (amount < 1_000) return String(amount);
  if (amount < 10_000) return `${(Math.floor(amount / 100) / 10).toString()}k`;
  return `${Math.floor(amount / 1_000)}k`;
};

/**
 * `state`: full / bonus, where there is no countdown to show. Above capacity reads
 * "+870 bonus", not "over cap": the landing bonus and Waystation grants are paid above it on purpose, and
 * "over cap" read like a penalty (first-15 playtest 2026-11-28); "reserve" read wrong too (owner 2026-11-30).
 */
const orbRefillLine = (input: OrbInput): { text: string; label: string; state?: boolean } => {
  const { nextRefillAt } = input;
  // Nothing accrues at or above the cap (runtime-manpower.ts), so there is no batch to count down to:
  // say so instead of dropping the line (playtest 2026-11-18). Same words as the Manpower panel.
  if (input.manpower > input.manpowerCap) {
    const amount = Math.floor(input.manpower - input.manpowerCap);
    const reserve = amount.toLocaleString("en-US");
    // Short form on the plate ("+2.6k bonus").
    // The screen-reader label keeps the exact amount.
    return { text: `+${formatReserveShort(amount)} bonus`, label: `, ${reserve} bonus above capacity: refill resumes below ${Math.floor(input.manpowerCap).toLocaleString("en-US")}`, state: true };
  }
  if (input.manpower >= input.manpowerCap && input.manpowerCap > 0) return { text: "full", label: ", full: no batch until you spend", state: true };
  if (nextRefillAt === undefined) return { text: "", label: "" };
  const batch = orbBatchAmount(input);
  if (batch === undefined && input.regenPerMinute !== undefined && input.regenPerMinute <= 0) return { text: "paused", label: ", regen paused" };
  const eta = formatRefillCountdown(nextRefillAt - input.nowMs);
  if (batch === undefined) return { text: `next batch ${eta}`, label: `, next batch in ${eta}` };
  const amount = batch.toLocaleString("en-US");
  return { text: `+${amount} in ${eta}`, label: `, next batch +${amount} in ${eta}` };
};

/** The meter runs clockwise from lower left to lower right; the plate sits in the gap at the foot. */
const METER_FROM = -135;
const METER_SPAN = 270;
const METER_R = 77;

const onCircle = (r: number, deg: number): string => {
  const a = (deg * Math.PI) / 180;
  return `${(90 + r * Math.sin(a)).toFixed(1)} ${(90 - r * Math.cos(a)).toFixed(1)}`;
};

/** An arc over `share` (0..1) of the meter's sweep at radius `r`. */
export const orbArcPath = (r: number, share: number): string => {
  const span = METER_SPAN * Math.min(1, Math.max(0, share));
  return `M${onCircle(r, METER_FROM)} A${r} ${r} 0 ${span > 180 ? 1 : 0} 1 ${onCircle(r, METER_FROM + span)}`;
};

/** Rim arc for manpower staged in flags, as a share of the manpower cap; "" when none is staged. */
export const orbFlagArcHtml = (input: Pick<OrbInput, "flagStaged" | "manpowerCap" | "flagDrainPerMin">): string => {
  const staged = input.flagStaged ?? 0;
  if (!(staged >= 1) || !(input.manpowerCap > 0)) return "";
  const draining = (input.flagDrainPerMin ?? 0) >= 0.5 ? " hud-v2-orb-flag-arc-draining" : "";
  return `<path d="${orbArcPath(86.5, Math.max(0.01, staged / input.manpowerCap))}" class="hud-v2-orb-flag-arc${draining}"/>`;
};

export const orbHtml = (input: OrbInput): string => {
  const fill = orbFill(input.manpower, input.manpowerCap);
  const line = orbRefillLine(input);
  const refill = line.text ? `<span class="hud-v2-orb-refill${line.state ? " hud-v2-orb-refill-state" : ""}">${line.text}</span>` : "";
  const overCapacity = input.manpower > input.manpowerCap;
  const batch = orbBatchAmount(input);
  const next = batch !== undefined ? orbFill(input.manpower + batch, input.manpowerCap) : fill;
  const meter = orbMeterStyle(input.color);
  const drain = flagDrainLabel(input.flagDrainPerMin ?? 0);
  const drainHtml = drain ? `<span class="hud-v2-orb-drain">${drain}</span>` : "";
  const staged = Math.floor(input.flagStaged ?? 0);
  const flagsLabel = drain ? `, ${drain.replace("→", "to")}` : staged > 0 ? `, ${staged} in flags` : "";
  const label = `Manpower ${Math.floor(input.manpower)} of ${Math.floor(input.manpowerCap)}${line.label}${flagsLabel}`;
  const arc = (cls: string, share: number): string => `<path class="hud-v2-orb-meter ${cls}"${meter} d="${orbArcPath(METER_R, share)}"/>`;
  return `<button type="button" class="hud-v2-orb${fill <= 0.02 ? " hud-v2-orb-empty" : ""}${drain ? " hud-v2-orb-draining" : ""}" data-hud-v2-open="manpower"${hudExplainAttr(overCapacity ? "reserve" : "manpower")} aria-label="${label}" title="${label}. ${MANPOWER_HINT}">
    <svg viewBox="0 0 180 180" aria-hidden="true">
      <circle cx="90" cy="90" r="77" class="hud-v2-orb-frame"/>
      <circle cx="90" cy="90" r="88.5" class="hud-v2-orb-rim"/>
      <path class="hud-v2-orb-track" d="${orbArcPath(METER_R, 1)}"/>${next > fill ? arc("hud-v2-orb-meter-next", next) : ""}${fill > 0 ? arc("hud-v2-orb-meter-now", fill) : ""}${orbFlagArcHtml(input)}
    </svg>
    <span class="hud-v2-orb-plate"><span class="hud-v2-orb-figure"><span class="hud-v2-orb-value">${Math.floor(input.manpower).toLocaleString("en-US")}</span><span class="hud-v2-orb-cap">/${Math.floor(input.manpowerCap).toLocaleString("en-US")}</span></span>${drainHtml || refill}</span>
  </button>`;
};
