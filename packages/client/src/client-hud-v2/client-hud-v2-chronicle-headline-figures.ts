// The figures in "Since you last looked" are buttons (owner 2026-12-29: "gained 23 tiles lost 27 tiles that should all be
// clickable"): a press shows where it happened. On a phone ‹ › then step through that figure's own events only; on desktop,
// where the list stays beside the map, pressing again goes to the next one. A figure whose events carry no place is plain text.

import type { PersonalActivityCard } from "@border-empires/game-domain";
import { screen, type HudV2Deps } from "./client-hud-v2-context.js";
import { chronicleRowShowClick, showChronicleOnMap } from "./client-hud-v2-chronicle-show.js";
import { startChronicleRun } from "./client-hud-v2-chronicle-viewer.js";

export type HeadlineFigure = "built" | "waystations" | "gained" | "townsTaken" | "lost" | "townsLost" | "afcsLost" | "raided" | "newStart";
/** A run of a headline line's text; one with a figure can be pressed. */
export type HeadlinePart = { text: string; figure?: HeadlineFigure };

/** What one card counts towards (cardGround, cardCoinRaided). */
export type HeadlineCardCounts = { tilesLost: number; tilesGained: number; afcsLost: number; coinRaided: number };

/** "23 tiles, 1 town and 2 AFCs" as parts. */
export const joinedParts = (figures: readonly HeadlinePart[]): HeadlinePart[] =>
  figures.flatMap((part, i) => (i === 0 ? [part] : [{ text: i === figures.length - 1 ? " and " : ", " }, part]));

/** The rows behind each figure, newest first, as the list shows them. */
export const headlineFigureCards = (
  cards: readonly PersonalActivityCard[],
  countsOf: (card: PersonalActivityCard) => HeadlineCardCounts
): Partial<Record<HeadlineFigure, string[]>> => {
  const out: Partial<Record<HeadlineFigure, string[]>> = {};
  const add = (figure: HeadlineFigure, card: PersonalActivityCard): void => {
    (out[figure] ??= []).push(card.id);
  };
  for (const card of [...cards].sort((a, b) => b.occurredAt - a.occurredAt)) {
    const counts = countsOf(card);
    if (counts.tilesGained > 0) add("gained", card);
    if (counts.tilesLost > 0) add("lost", card);
    if (counts.afcsLost > 0) add("afcsLost", card);
    if (counts.coinRaided > 0) add("raided", card);
    if (card.kind === "BUILDING_COMPLETED") add("built", card);
    else if (card.kind === "WAYSTATION_ACTIVATED") add("waystations", card);
    else if (card.kind === "TOWN_CAPTURED") add("townsTaken", card);
    else if (card.kind === "TOWN_LOST") add("townsLost", card);
  }
  return out;
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** One headline line; `start` is where a new start was given, when known. */
export const headlineLineHtml = (
  parts: readonly HeadlinePart[],
  cards: Partial<Record<HeadlineFigure, readonly string[]>>,
  start?: { x: number; y: number }
): string =>
  parts.map(({ text, figure }) => {
    const button = (attrs: string): string => `<button type="button" class="v2c-headline-fig" ${attrs}>${esc(text)}</button>`;
    if (figure === "newStart" && start) return button(`data-v2-headline-at data-x="${start.x}" data-y="${start.y}"`);
    const ids = figure ? cards[figure] : undefined;
    return ids && ids.length > 0 ? button(`data-v2-headline-cards="${esc(JSON.stringify(ids))}"`) : esc(text);
  }).join("");

/** A press on a figure. `rerender` redraws the list. True when handled. */
export const chronicleHeadlineClick = (deps: HudV2Deps, target: Element, rerender: () => void, doc: Document = document): boolean => {
  const at = target.closest<HTMLElement>("[data-v2-headline-at]");
  if (at) {
    showChronicleOnMap(deps, [{ x: Number(at.dataset.x), y: Number(at.dataset.y) }], at.textContent ?? "");
    deps.renderHud();
    return true;
  }
  const figure = target.closest<HTMLElement>("[data-v2-headline-cards]");
  if (!figure) return false;
  const ids = JSON.parse(figure.dataset.v2HeadlineCards ?? "[]") as string[];
  // The figures count every House, so a House filter that hides their rows comes off.
  if (screen.chronicleRival) {
    screen.chronicleRival = "";
    rerender();
  }
  const phone = doc.body.classList.contains("hud-v2-compact");
  const stop = startChronicleRun(new Set(ids), phone ? undefined : screen.chronicleSelectedId, doc);
  if (!stop) return true;
  chronicleRowShowClick(deps, stop, rerender);
  if (!phone) doc.querySelector("#v2c-drawer .v2c-row-sel")?.scrollIntoView({ block: "nearest" });
  return true;
};
