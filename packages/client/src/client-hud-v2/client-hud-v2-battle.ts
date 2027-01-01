// Battle screen for the new HUD: you on the left, the defender on the right,
// the outcome in the bottom middle. The preview wraps the existing effort
// sheet (it still owns validation and sending; this view forwards to its
// buttons). After launch it follows the live capture, then shows the result.

import { isWarningNote } from "../client-attack-sheet-notes/client-attack-sheet-notes.js";
import type { CrestCosmeticId, FrontierCombatSideBreakdown } from "@border-empires/shared";
import { emblemFaceHtml, emblemInitial } from "../client-house-crest/client-house-crest.js";
import { fightPanelHtml, type FightLook } from "../client-battle-banner/client-battle-course.js";
import type { TileCombatBreakdown } from "../client-types.js";

export type BattleSide = { id: string; name: string; color: string | undefined; crest?: CrestCosmeticId | undefined; role: string; sub: string };

/** `note` is the sheet's own line under the effort: "60 MP", or "2:1" when the attack is sized in regiments. */
export type BattleEffort = { key: string; label: string; amount: number; note?: string; active: boolean };

/** One spot of the effort sheet's Flag distance switch, mirrored so the battle screen doesn't hide it. */
/** One choice of the sheet's This tile / All N connected switch. */
export type BattleScope = { index: string; label: string; detail: string; active: boolean };
export type BattleFlagSpot = { index: string; label: string; detail: string; tone: string; hint: string; active: boolean };
/** One choice of the sheet's "Then the flag" row: what a new muster flag does after the attack. */
export type BattleFlagOrder = { index: string; label: string; hint: string; active: boolean };

/** A part of the sheet folded behind one button. */
export type BattleFold = { label: string; open: boolean } | undefined;
export type BattleFolds = { details: BattleFold; flag: BattleFold };

export type BattlePreviewInput = {
  title: string;
  coords: { x: number; y: number };
  you: BattleSide;
  them: BattleSide;
  breakdown: TileCombatBreakdown | undefined;
  /** Win chance as shown by the effort sheet for the current commitment, 0..100. */
  winPct: number | undefined;
  efforts: BattleEffort[];
  commit: number | undefined;
  /** Present when the attack raises a new muster flag: where to put it (docs/launch-attack-flag-placement-plan.md). */
  flagSpots?: BattleFlagSpot[] | undefined;
  /** Present with a new flag: its orders after the attack (client-launch-flag-orders.ts). */
  flagOrders?: BattleFlagOrder[] | undefined;
  scopes?: BattleScope[] | undefined;
  /** The sheet's notes, one per line: what the attack spends, nearby towns' growth, the launch tile at risk, the flag's fill. */
  notes?: readonly string[] | undefined;
  folds?: BattleFolds | undefined;
  /** The sheet holds Go; the last note says why. */
  held?: boolean | undefined;
  /** Why there are no odds; "Reading the odds…" when they are only on their way. */
  noOdds?: string | undefined;
};

export type BattleLiveInput = {
  title: string;
  coords: { x: number; y: number };
  you: BattleSide;
  them: BattleSide;
  breakdown: TileCombatBreakdown | undefined;
  winPct: number | undefined;
  /** How the fight stands right now, when the server said how it goes. */
  look?: FightLook | undefined;
  secondsLeft: number;
  totalSeconds: number;
};

export type BattleResultInput = {
  title: string;
  coords: { x: number; y: number };
  you: BattleSide;
  them: BattleSide;
  breakdown: TileCombatBreakdown | undefined;
  won: boolean;
  headline: string;
  detail: string;
  manpowerLoss: number | undefined;
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "Win chance 62% · costs 120 manpower" → 62. */
export const parseWinPct = (text: string | null | undefined): number | undefined => {
  const match = /(\d+(?:\.\d+)?)\s*%/.exec(text ?? "");
  return match ? Math.round(Number(match[1])) : undefined;
};

/** The effort sheet's note text, one entry per line. */
export const sheetNotes = (text: string | null | undefined): string[] =>
  (text ?? "").split("\n").map((line) => line.trim()).filter(Boolean);

const notesHtml = (notes: readonly string[] | undefined): string =>
  notes && notes.length > 0 ? `<div class="v2b-notes">${notes.map((n) => `<span class="v2b-note${isWarningNote(n) ? " v2b-note-warning" : ""}">${esc(n)}</span>`).join("")}</div>` : "";

const pctOf = (mult: number): string => {
  const delta = Math.round((mult - 1) * 100);
  return `${delta >= 0 ? "+" : "−"}${Math.abs(delta)}%`;
};

const rowsHtml = (entries: FrontierCombatSideBreakdown["infrastructure"], goodWhenUp: boolean): string =>
  entries.map((e) => {
    const good = goodWhenUp ? e.mult >= 1 : e.mult < 1;
    return `<div class="v2b-row"><span>${esc(e.label)}</span><span class="v2b-${good ? "good" : "bad"}">${pctOf(e.mult)}</span></div>`;
  }).join("");

const sideHtml = (side: BattleSide, breakdown: FrontierCombatSideBreakdown | undefined, mine: boolean, noOdds = "Reading the odds…"): string => {
  const body = breakdown
    ? `${breakdown.infrastructure.length + breakdown.battle.length > 0 ? `<div class="v2b-row"><span>Base strength</span><span>${Math.round(breakdown.base)}</span></div>` : ""}
       ${breakdown.infrastructure.length > 0 ? `<div class="v2b-h">Infrastructure</div>${rowsHtml(breakdown.infrastructure, mine)}` : ""}
       ${breakdown.battle.length > 0 ? `<div class="v2b-h">This battle</div>${rowsHtml(breakdown.battle, mine)}` : ""}
       <div class="v2b-eff"><span>Effective</span><b>${Math.round(breakdown.effective)}</b></div>`
    : `<div class="v2s-empty">${esc(noOdds)}</div>`;
  return `<section class="v2b-side v2b-side-${mine ? "you" : "them"}">
    <div class="v2b-side-head"><span class="v2b-crest house-emblem" aria-hidden="true">${emblemFaceHtml(emblemInitial(side.name), side.crest, side.color ?? "#5a4828")}</span>
      <span><span class="v2b-role">${esc(side.role)}</span><span class="v2b-name">${esc(side.name)}</span><span class="v2b-sub">${esc(side.sub)}</span></span></div>
    ${body}
  </section>`;
};

const headHtml = (phase: string, tone: string, title: string, coords: { x: number; y: number }): string =>
  `<div class="v2b-head"><span class="v2b-phase v2b-phase-${tone}">${esc(phase)}</span><span class="v2b-title">${esc(title)}</span><span class="v2b-coords">(${coords.x}, ${coords.y})</span></div>`;

const ring = (pct: number, color: string, inner: string, label: string): string =>
  `<div class="v2b-ring" role="img" aria-label="${esc(label)}" style="background:conic-gradient(${color} ${pct}%, #3a3125 0)"><span class="v2b-ring-in">${inner}</span></div>`;

const flagSpotsHtml = (spots: readonly BattleFlagSpot[] | undefined): string =>
  spots && spots.length > 0
    ? `<div class="v2b-flag"><span class="v2b-panel-title">Flag distance <small class="v2b-flag-warn" title="An enemy who takes the flag's tile takes the manpower staged on it">Can be captured</small></span>
        <div class="v2b-efforts" role="radiogroup" aria-label="Where to raise the muster flag">${spots.map((s) => `<button type="button" role="radio" aria-checked="${s.active}" class="v2b-effort v2b-flag-spot${s.active ? " v2b-effort-on" : ""}" data-tone="${esc(s.tone)}" data-v2-battle-flag-spot="${esc(s.index)}" title="${esc(s.hint)}" aria-label="${esc(`${s.label}: ${s.hint}`)}"><b>${esc(s.label)}</b><span>${esc(s.detail)}</span></button>`).join("")}</div></div>`
    : "";

/** What the picked order does, in sight: a phone has no tooltips (fast playtest run 10, pt-grandparent). */
const flagOrderHintHtml = (orders: readonly BattleFlagOrder[]): string => {
  const hint = orders.find((o) => o.active)?.hint;
  return hint ? `<p class="v2b-flag-hint">${esc(hint)}</p>` : "";
};

const flagOrdersHtml = (orders: readonly BattleFlagOrder[] | undefined): string =>
  orders && orders.length > 0
    ? `<div class="v2b-flag v2b-flag-orders"><span class="v2b-panel-title">Then the flag</span>
        <div class="v2b-efforts" role="radiogroup" aria-label="What the new flag does after the attack">${orders.map((o) => `<button type="button" role="radio" aria-checked="${o.active}" class="v2b-effort${o.active ? " v2b-effort-on" : ""}" data-v2-battle-flag-order="${esc(o.index)}" title="${esc(o.hint)}" aria-label="${esc(`${o.label}: ${o.hint}`)}"><b>${esc(o.label)}</b></button>`).join("")}</div>${flagOrderHintHtml(orders)}</div>`
    : "";

const scopesHtml = (scopes: readonly BattleScope[] | undefined): string =>
  scopes && scopes.length > 0
    ? `<div class="v2b-flag"><span class="v2b-panel-title">Attack</span>
        <div class="v2b-efforts" role="radiogroup" aria-label="Which tiles to attack">${scopes.map((s) => `<button type="button" role="radio" aria-checked="${s.active}" class="v2b-effort${s.active ? " v2b-effort-on" : ""}" data-v2-battle-scope="${esc(s.index)}"><b>${esc(s.label)}</b><span>${esc(s.detail)}</span></button>`).join("")}</div></div>`
    : "";

const foldHtml = (key: keyof BattleFolds, fold: BattleFold): string =>
  fold ? `<button type="button" class="v2b-fold" data-v2-battle-fold="${key}" aria-expanded="${fold.open}">${esc(fold.label.replace(/\s*[▸▾]\s*$/, ""))} ${fold.open ? "▾" : "▸"}</button>` : "";

export const battlePreviewHtml = (input: BattlePreviewInput): string => {
  const pct = input.winPct ?? (input.breakdown ? Math.round(input.breakdown.winChance * 100) : undefined);
  const efforts = input.efforts.map((e) => `<button type="button" role="radio" aria-checked="${e.active}" class="v2b-effort${e.active ? " v2b-effort-on" : ""}" data-v2-battle-effort="${esc(e.key)}"><b>${esc(e.label)}</b><span>${esc(e.note || `${e.amount} MP`)}</span></button>`).join("");
  // Launch Attack's presets have no slider readout; the chosen preset's amount is the cost.
  const flagFold = input.folds?.flag;
  const commit = input.commit ?? input.efforts.find((e) => e.active)?.amount;
  return `${headHtml("ASSAULT", "gold", input.title, input.coords)}
    ${sideHtml(input.you, input.breakdown?.attacker, true, input.noOdds)}
    ${sideHtml(input.them, input.breakdown?.defender, false, input.noOdds)}
    <div class="v2b-panel" data-v2-scroll="battle">
      <div class="v2b-panel-top">
        ${ring(pct ?? 0, "#d9b25c", pct !== undefined ? `<b>${pct}</b><small>%</small>` : "<small>—</small>", pct !== undefined ? `${pct} percent win chance` : "Win chance unknown")}
        <div class="v2b-panel-main"><span class="v2b-panel-title">Win chance</span><div class="v2b-efforts" role="radiogroup" aria-label="Effort">${efforts}</div>
        ${commit !== undefined && !input.notes?.length ? `<span class="v2b-cost">Cost <b>${commit} MP</b></span>` : ""}</div>
      </div>
      ${notesHtml(input.notes)}${foldHtml("details", input.folds?.details)}
      ${scopesHtml(input.scopes)}
      ${foldHtml("flag", flagFold)}${flagFold?.open === false ? "" : `${flagSpotsHtml(input.flagSpots)}${flagOrdersHtml(input.flagOrders)}`}
      <div class="v2b-panel-actions"><button type="button" class="v2s-btn v2s-btn-primary v2b-go" data-v2-battle-go${input.held ? " disabled" : ""}>Confirm attack</button><button type="button" class="v2s-btn" data-v2-battle-cancel>Back<span class="v2-key-hint"> · Esc</span></button></div>
    </div>`;
};

export const battleLiveHtml = (input: BattleLiveInput): string => {
  const pct = input.totalSeconds > 0 ? Math.round((input.secondsLeft / input.totalSeconds) * 100) : 0;
  return `${headHtml("BATTLE IN PROGRESS", "red", input.title, input.coords)}
    ${sideHtml(input.you, input.breakdown?.attacker, true)}
    ${sideHtml(input.them, input.breakdown?.defender, false)}
    <div class="v2b-panel v2b-panel-live">
      <div class="v2b-panel-top">
        ${ring(pct, "#d06a5a", `<b>${input.secondsLeft}s</b><small>of ${input.totalSeconds}</small>`, `${input.secondsLeft} seconds until the battle resolves`)}
        <div class="v2b-panel-main"><span class="v2b-panel-title">Battle in progress</span>
          ${input.look ? fightPanelHtml(input.look) : ""}
          <span class="v2b-facts">${input.winPct !== undefined ? `<span>Odds <b>${input.winPct}%</b></span>` : ""}</span></div>
      </div>
      <div class="v2b-panel-actions"><button type="button" class="v2s-btn" data-v2-close>Back to map</button><button type="button" class="v2s-btn v2s-btn-danger" data-v2-battle-abort>Cancel attack</button></div>
    </div>`;
};

export const battleResultHtml = (input: BattleResultInput): string =>
  `${headHtml("RESOLVED", input.won ? "green" : "amber", input.title, input.coords)}
    ${sideHtml(input.you, input.breakdown?.attacker, true)}
    ${sideHtml(input.them, input.breakdown?.defender, false)}
    <div class="v2b-panel v2b-panel-${input.won ? "won" : "held"}">
      <div class="v2b-panel-top">
        <div class="v2b-result-ico" aria-hidden="true">${input.won ? "✓" : "⛨"}</div>
        <div class="v2b-panel-main"><span class="v2b-result-title">${esc(input.headline)}</span><span class="v2b-result-body">${esc(input.detail)}</span>
          ${input.manpowerLoss ? `<span class="v2b-cost">−${Math.round(input.manpowerLoss)} MP</span>` : ""}</div>
      </div>
      <div class="v2b-panel-actions"><button type="button" class="v2s-btn v2s-btn-primary" data-v2-battle-show>Show tile</button><button type="button" class="v2s-btn" data-v2-close>Close<span class="v2-key-hint"> · Esc</span></button></div>
    </div>`;
