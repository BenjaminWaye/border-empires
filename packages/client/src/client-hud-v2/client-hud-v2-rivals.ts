// Top-right of the new HUD: the season clock line and the rivals strip.
// Rivals show wars first, then truces, then allies, then everyone else you've met, capped,
// with an overflow count that opens Diplomacy. Stance is an icon plus text, never colour alone.

import type { ActiveTruceView, SeasonVictoryObjectiveView, SeasonWinnerView } from "../client-types.js";
import { socialRemainingLabel } from "../client-panel-html/client-panel-html.js";
import { seasonWinnerName, seasonWinnerPath } from "./client-hud-v2-season-winner.js";
import type { CrestCosmeticId } from "@border-empires/shared";
import { emblemFaceHtml, emblemInitial } from "../client-house-crest/client-house-crest.js";

export type RivalInput = {
  me: string;
  metPlayerIds: ReadonlySet<string>;
  allies: readonly string[];
  activeTruces: readonly ActiveTruceView[];
  /** Who is at war with you now (warOpponentIds); they read WAR, not NO PACT. */
  warPlayerIds?: ReadonlySet<string>;
  nameOf: (playerId: string) => string;
  colorOf: (playerId: string) => string | undefined;
  /** A House's crest (cosmetic); its initial shows when unset. */
  crestOf?: (playerId: string) => CrestCosmeticId | undefined;
  nowMs: number;
};

export type RivalToken = { id: string; name: string; initial: string; crest?: CrestCosmeticId | undefined; color: string; stance: "war" | "truce" | "ally" | "met"; label: string };

export const RIVAL_STRIP_CAP = 5;

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const hoursLeft = (endsAt: number, nowMs: number): string => {
  const h = Math.max(0, Math.ceil((endsAt - nowMs) / 3_600_000));
  return h >= 1 ? `${h}h` : "<1h";
};

/** Wars first, then truces (soonest to end), then allies, then the rest you've met; past the cap is the overflow count. */
export const rivalTokens = (input: RivalInput): { shown: RivalToken[]; hidden: number } => {
  const tokens: RivalToken[] = [];
  const seen = new Set<string>();
  const friendly = new Set([...input.allies, ...input.activeTruces.map((t) => t.otherPlayerId)]);
  for (const id of input.warPlayerIds ?? []) {
    if (id === input.me || seen.has(id) || friendly.has(id)) continue;
    seen.add(id);
    tokens.push(token(input, id, "war", "WAR"));
  }
  const truces = [...input.activeTruces].filter((t) => t.otherPlayerId !== input.me).sort((a, b) => a.endsAt - b.endsAt);
  for (const t of truces) {
    if (seen.has(t.otherPlayerId)) continue;
    seen.add(t.otherPlayerId);
    tokens.push(token(input, t.otherPlayerId, "truce", `TRUCE ${socialRemainingLabel(t.endsAt, input.nowMs)}`));
  }
  for (const id of input.allies) {
    if (id === input.me || seen.has(id)) continue;
    seen.add(id);
    tokens.push(token(input, id, "ally", "FEALTY"));
  }
  for (const id of input.metPlayerIds) {
    if (id === input.me || seen.has(id)) continue;
    seen.add(id);
    tokens.push(token(input, id, "met", "NO PACT"));
  }
  return { shown: tokens.slice(0, RIVAL_STRIP_CAP), hidden: Math.max(0, tokens.length - RIVAL_STRIP_CAP) };
};

const token = (input: RivalInput, id: string, stance: RivalToken["stance"], label: string): RivalToken => {
  const name = input.nameOf(id) || "Empire";
  return { id, name, initial: emblemInitial(name), crest: input.crestOf?.(id), color: input.colorOf(id) ?? "#5a4828", stance, label };
};

/** "TRUCE 22h" → "Truce 22h" for the hover title; the stance line under the name already says it. */
const stanceTitle = (label: string): string => label.charAt(0) + label.slice(1).replace(/^[A-Z]+/, (w) => w.toLowerCase());

// "TRUCE 1h 23m" no longer fits the 58px token on one line; keep the time
// together so it wraps as "TRUCE" / "1h 23m" rather than "TRUCE 1h" / "23m".
const stanceLabelHtml = (label: string): string => {
  const space = label.indexOf(" ");
  if (space < 0 || !label.startsWith("TRUCE ")) return esc(label);
  return `${esc(label.slice(0, space))} <span class="hud-v2-rival-time">${esc(label.slice(space + 1))}</span>`;
};

export const rivalsHtml = (input: RivalInput): string => {
  const { shown, hidden } = rivalTokens(input);
  const items = shown.map((t) => `<button type="button" class="hud-v2-rival hud-v2-rival-${t.stance}" data-hud-v2-diplomacy="${esc(t.id)}" aria-label="${esc(t.name)}, ${esc(t.label.toLowerCase())}" title="${esc(t.name)} · ${esc(stanceTitle(t.label))}">
      <span class="hud-v2-rival-token" style="background:${esc(t.color)}">${emblemFaceHtml(t.initial, t.crest)}</span>
      <span class="hud-v2-rival-name">${esc(t.name)}</span><span class="hud-v2-rival-stance">${stanceLabelHtml(t.label)}</span>
    </button>`).join("");
  const more = hidden > 0 ? `<button type="button" class="hud-v2-rival-more" data-hud-v2-open="diplomacy" aria-label="All empires you've met">+${hidden}</button>` : "";
  return items + more;
};

/** The one victory path someone is holding right now, if any. */
export const holdingObjective = (objectives: readonly SeasonVictoryObjectiveView[]): SeasonVictoryObjectiveView | undefined =>
  objectives
    .filter((o) => o.conditionMet && o.leaderName)
    .sort((a, b) => (a.holdRemainingSeconds ?? Infinity) - (b.holdRemainingSeconds ?? Infinity) || a.name.localeCompare(b.name))[0];

/** This page's sector as the sector list titles it ("Sector #004 · Imperial Sector"), once the list has loaded. */
export const hereSectorTitle = (rows: ReadonlyArray<{ here: boolean; title: string }> | undefined): string | undefined =>
  rows?.find((row) => row.here)?.title;

/**
 * Once a winner is crowned the race is over: name the winner and the path, not whoever is still "holding".
 * `sectorTitle` heads the box: which sector this is was written nowhere in game (owner, 2026-12-11).
 */
export const seasonClockHtml = (
  objectives: readonly SeasonVictoryObjectiveView[],
  winner?: SeasonWinnerView,
  me = "",
  nameOf: (playerId: string) => string = () => "",
  sectorTitle?: string
): string => {
  const sector = sectorTitle ? `<span class="hud-v2-season-sector">${esc(sectorTitle)}</span>` : "";
  if (winner) {
    return `${sector}<span class="hud-v2-season-title">Victory race</span><span class="hud-v2-season-line hud-v2-season-won">♛ <b>${esc(seasonWinnerName(winner, me, nameOf))}</b> won ${esc(seasonWinnerPath(winner))}</span>`;
  }
  const holding = holdingObjective(objectives);
  if (!holding) return `${sector}<span class="hud-v2-season-title">Victory race</span><span class="hud-v2-season-line">Nobody holding a path</span>`;
  const left = holding.holdRemainingSeconds !== undefined ? ` · ${hoursLeft(Date.now() + holding.holdRemainingSeconds * 1000, Date.now())}` : "";
  return `${sector}<span class="hud-v2-season-title">Victory race</span><span class="hud-v2-season-line hud-v2-season-holding">⧗ <b>${esc(holding.leaderName)}</b> holding ${esc(holding.name)}${left}</span>`;
};
