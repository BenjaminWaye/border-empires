// "While you were away" on the Chronicle's Yours view: truces that ended and
// truce offers that ran out between the player's last look and this visit
// (Run 7 PR 11: truces lapsed and offers expired overnight with no notice).
// It sits right under the "Since you last looked" headline and uses its box.
//
// Built from the gateway's DIPLOMACY rows (TRUCE_ENDED, TRUCE_BROKEN,
// TRUCE_OFFER_EXPIRED) the timeline already carries, so the window comes from
// server records: the read watermark (lastActivitySeenAt, stored with the
// player's profile) up to when the player last came to the game. The Chronicle opens on
// its own at login when any of these rows is unread.

import type { PersonalActivityCard, PersonalActivityDiplomacyCard } from "@border-empires/game-domain";
import type { PlayerNameLookup } from "../client-activity-dashboard/client-activity-dashboard-names.js";

export const AWAY_DIPLOMACY_HEADING = "While you were away";
/** Rows shown before the rest fold into "+N more". */
export const AWAY_DIPLOMACY_MAX_LINES = 5;

export type AwayDiplomacyInput = {
  me: string;
  cards: readonly PersonalActivityCard[];
  /** The read watermark when the Chronicle opened. */
  awaySince: number;
  /** When the player last came to the game (chronicleSessionStartedAt); later rows happened while they were here. */
  awayUntil?: number | undefined;
  nameOf: PlayerNameLookup;
};

/** A truce that gave way to fealty ends in the same gateway call the bond is formed in. */
const FEALTY_REPLACED_TRUCE_MS = 5_000;

const replacedByFealty = (ended: PersonalActivityDiplomacyCard, cards: readonly PersonalActivityCard[]): boolean =>
  cards.some((card) => card.kind === "DIPLOMACY" && card.event === "ALLIANCE_FORMED" && card.counterpartyPlayerId === ended.counterpartyPlayerId
    && Math.abs(card.occurredAt - ended.occurredAt) <= FEALTY_REPLACED_TRUCE_MS);

/** One short line per lapse, newest first, each said once. */
export const awayDiplomacyLines = (input: AwayDiplomacyInput): string[] => {
  const lines: string[] = [];
  for (const card of input.cards) {
    if (card.kind !== "DIPLOMACY" || card.occurredAt <= input.awaySince) continue;
    if (input.awayUntil !== undefined && card.occurredAt > input.awayUntil) continue;
    const other = input.nameOf(card.counterpartyPlayerId) ?? card.counterpartyName;
    const byMe = card.byPlayerId === input.me;
    let line: string | undefined;
    if (card.event === "TRUCE_ENDED") line = replacedByFealty(card, input.cards) ? undefined : `Truce with ${other} ended.`;
    // A truce the player broke themselves is not news to them.
    else if (card.event === "TRUCE_BROKEN" && !byMe) line = `${other} broke your truce.`;
    else if (card.event === "TRUCE_OFFER_EXPIRED") line = byMe ? `Your truce offer to ${other} expired.` : `${other}'s truce offer expired.`;
    if (line && !lines.includes(line)) lines.push(line);
  }
  if (lines.length <= AWAY_DIPLOMACY_MAX_LINES) return lines;
  return [...lines.slice(0, AWAY_DIPLOMACY_MAX_LINES - 1), `+${lines.length - (AWAY_DIPLOMACY_MAX_LINES - 1)} more below.`];
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The block, or "" when nothing lapsed while away. */
export const awayDiplomacyHtml = (input: AwayDiplomacyInput): string => {
  const lines = awayDiplomacyLines(input);
  if (lines.length === 0) return "";
  return `<div class="v2c-headline v2c-headline-loss v2c-away-diplomacy" role="status"><span class="v2c-headline-h">${AWAY_DIPLOMACY_HEADING}</span>${lines.map((line) => `<p class="v2c-headline-line">${esc(line)}</p>`).join("")}</div>`;
};
