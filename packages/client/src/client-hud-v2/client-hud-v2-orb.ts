// Bottom-right manpower orb for the new HUD. The fill is the pool, in your empire colour; the line
// under the number is the next batch: its size and when it lands. While muster flags refill from the pool, a
// "−N/min → flags" line and an amber arc on the rim (manpower staged in flags) show where it is going
// (owner request 2026-11-27). Clicking opens the manpower panel.

import type { ClientState } from "../client-state/client-state.js";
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
 * The liquid is your empire's colour, shaded so the level shows against the dark glass and the white numbers stay
 * readable: near-black colours are lifted, pale ones darkened harder, the rest darkened a quarter. Unknown colours keep the gold.
 */
export const orbLiquidStyle = (color: string | undefined): string => {
  const c = color?.trim();
  if (!c || !SAFE_COLOR.test(c)) return "";
  const lum = hexLuminance(c);
  const mix = lum !== undefined && lum < 0.04 ? `${c} 55%, #fff` : lum !== undefined && lum > 0.4 ? `${c} 55%, #000` : `${c} 75%, #000`;
  return ` style="fill: color-mix(in srgb, ${mix})"`;
};

/** Fill fraction, clamped to 0..1 so overflow manpower never draws outside the orb. */
export const orbFill = (manpower: number, cap: number): number =>
  manpower <= 0 ? 0 : cap > 0 ? Math.min(1, manpower / cap) : 1;

/** Share of the held pool beyond capacity; controls the bubbling intensity. */
export const orbOverflowFraction = (manpower: number, cap: number): number =>
  manpower > 0 && manpower > cap ? Math.min(1, (manpower - Math.max(0, cap)) / manpower) : 0;

const OVERFLOW_BUBBLES = [
  { x: 39, y: 92, r: 3, delay: -0.4 },
  { x: 139, y: 110, r: 3.5, delay: -1.6 },
  { x: 63, y: 48, r: 2, delay: -0.9 },
  { x: 121, y: 55, r: 2.5, delay: -2.2 },
  { x: 46, y: 136, r: 2.5, delay: -1.2 },
  { x: 130, y: 142, r: 2, delay: -0.2 }
];

const orbOverflowHtml = (input: OrbInput): string => {
  const fraction = orbOverflowFraction(input.manpower, input.manpowerCap);
  if (fraction === 0) return "";
  const bubbles = OVERFLOW_BUBBLES.slice(0, 2 + Math.ceil(fraction * 4)).map(b =>
    `<g class="hud-v2-orb-bubble" style="animation-delay:${b.delay}s"><circle cx="${b.x}" cy="${b.y}" r="${b.r}"/><circle class="hud-v2-orb-bubble-glint" cx="${b.x - 0.8}" cy="${b.y - 0.9}" r="0.7"/></g>`
  ).join("");
  const escaping = `<circle class="hud-v2-orb-escaped-bubble" cx="52" cy="20" r="2.5"/><circle class="hud-v2-orb-escaped-bubble" cx="128" cy="17" r="2" style="animation-delay:-1.3s"/>`;
  return `<g class="hud-v2-orb-overflow"${orbLiquidStyle(input.color)}><g clip-path="url(#hud-v2-orb-clip)"><g class="hud-v2-orb-surface"><path d="M23 48 C48 25 76 54 100 38 S137 38 157 53"/><path d="M28 57 C55 42 82 62 111 48 S139 50 152 60"/></g>${bubbles}</g>${escaping}</g>`;
};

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
 * `state`: full / bonus, the one line phones keep inside the orb (no countdown to show there). Above capacity reads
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
    // Short form in the orb ("+2.6k bonus"): the full "+2,637" ran past the 84px phone orb's rim.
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

/** Rim arc for manpower staged in flags, as a share of the manpower cap; "" when none is staged. */
export const orbFlagArcHtml = (input: Pick<OrbInput, "flagStaged" | "manpowerCap" | "flagDrainPerMin">): string => {
  const staged = input.flagStaged ?? 0;
  if (!(staged >= 1) || !(input.manpowerCap > 0)) return "";
  const circumference = 2 * Math.PI * 80;
  const length = Math.max(2, Math.min(1, staged / input.manpowerCap) * circumference);
  const draining = (input.flagDrainPerMin ?? 0) >= 0.5 ? " hud-v2-orb-flag-arc-draining" : "";
  return `<circle cx="90" cy="90" r="80" class="hud-v2-orb-flag-arc${draining}" stroke-dasharray="${length.toFixed(1)} ${circumference.toFixed(1)}" transform="rotate(-90 90 90)"/>`;
};

export const orbHtml = (input: OrbInput): string => {
  const fill = orbFill(input.manpower, input.manpowerCap);
  const level = Math.round(170 - fill * 150);
  // Once full, cover the entire clipped glass instead of leaving the wave below its top edge.
  const liquidPath = fill === 1 ? "M0 0 H180 V180 H0 Z"
    : `M0 ${level} C 45 ${level - 8}, 70 ${level + 8}, 90 ${level} S 140 ${level - 8}, 180 ${level} V 180 H 0 Z`;
  const line = orbRefillLine(input);
  const refill = line.text ? `<span class="hud-v2-orb-refill${line.state ? " hud-v2-orb-refill-state" : ""}">${line.text}</span>` : "";
  const overCapacity = input.manpower > input.manpowerCap;
  const overflow = orbOverflowHtml(input);
  // Phones show "Cap": "Capacity 10,000" ran ~90px wide in the 84px orb (UI review 2026-12-03). The button's
  // aria-label carries the full figure, so the visible words are display-only.
  const capPrefix = overCapacity
    ? `<span class="hud-v2-orb-cap-long">Capacity </span><span class="hud-v2-orb-cap-short">Cap </span>`
    : "/ ";
  const drain = flagDrainLabel(input.flagDrainPerMin ?? 0);
  const drainHtml = drain ? `<span class="hud-v2-orb-drain">${drain}</span>` : "";
  const staged = Math.floor(input.flagStaged ?? 0);
  const flagsLabel = drain ? `, ${drain.replace("→", "to")}` : staged > 0 ? `, ${staged} in flags` : "";
  const label = `Manpower ${Math.floor(input.manpower)} of ${Math.floor(input.manpowerCap)}${line.label}${flagsLabel}`;
  return `<button type="button" class="hud-v2-orb${fill <= 0.02 ? " hud-v2-orb-empty" : ""}" data-hud-v2-open="manpower"${hudExplainAttr(overCapacity ? "reserve" : "manpower")} aria-label="${label}" title="${label}. ${MANPOWER_HINT}">
    <svg viewBox="0 0 180 180" aria-hidden="true">
      <defs>
        <clipPath id="hud-v2-orb-clip"><circle cx="90" cy="90" r="74"/></clipPath>
      </defs>
      <circle cx="90" cy="90" r="86" class="hud-v2-orb-rim"/>
      <circle cx="90" cy="90" r="74" class="hud-v2-orb-glass"/>
      <g clip-path="url(#hud-v2-orb-clip)"><path class="hud-v2-orb-liquid"${orbLiquidStyle(input.color)} d="${liquidPath}"/></g>
      <circle cx="90" cy="90" r="74" class="hud-v2-orb-ring"/>${orbFlagArcHtml(input)}${overflow}
    </svg>
    <span class="hud-v2-orb-text"><span class="hud-v2-orb-label">Manpower</span><span class="hud-v2-orb-value">${Math.floor(input.manpower).toLocaleString("en-US")}</span><span class="hud-v2-orb-cap">${capPrefix}${Math.floor(input.manpowerCap).toLocaleString("en-US")}</span>${refill}${drainHtml}</span>
  </button>`;
};
