// The figures in "Since you last looked" are buttons (owner 2026-12-29: "gained 23 tiles lost 27 tiles that should all be
// clickable"): a press shows where it happened. On a phone ‹ › then step through that figure's own events only; on desktop,
// where the list stays beside the map, pressing again goes to the next one. A figure whose events carry no place is plain text.

import type { PersonalActivityCard } from "@border-empires/game-domain";
import { screen, type HudV2Deps } from "./client-hud-v2-context.js";
import { chronicleRowShowClick, showChronicleOnMap } from "./client-hud-v2-chronicle-show.js";
import { startChronicleRun } from "./client-hud-v2-chronicle-viewer.js";

export type HeadlineFigure = "camps" | "built" | "waystations" | "gained" | "townsTaken" | "lost" | "townsLost" | "afcsLost" | "raided" | "newStart";
/** A run of a headline line's text; one with a figure, or a place of its own, can be pressed. */
export type HeadlinePart = { text: string; figure?: HeadlineFigure; at?: { x: number; y: number } };

/** What one card counts towards (cardGround, cardCoinRaided). */
export type HeadlineCardCounts = { tilesLost: number; tilesGained: number; afcsLost: number; coinRaided: number; campsTaken: number };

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
    if (counts.campsTaken > 0) add("camps", card);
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
  parts.map(({ text, figure, at }) => {
    const button = (attrs: string): string => `<button type="button" class="v2c-headline-fig" ${attrs}>${esc(text)}</button>`;
    const place = at ?? (figure === "newStart" ? start : undefined);
    if (place) return button(`data-v2-headline-at data-x="${place.x}" data-y="${place.y}"`);
    const ids = figure ? cards[figure] : undefined;
    return ids && ids.length > 0 ? button(`data-v2-headline-cards="${esc(JSON.stringify(ids))}"`) : esc(text);
  }).join("");

/** The figure pressed last and the event it showed. */
let last: { figure: string; card: string | undefined } | undefined;

/** A press on a figure. `rerender` redraws the list. True when handled. */
export const chronicleHeadlineClick = (deps: HudV2Deps, target: Element, rerender: () => void, doc: Document = document): boolean => {
  const at = target.closest<HTMLElement>("[data-v2-headline-at]");
  if (at) {
    showChronicleOnMap(deps, [{ x: Number(at.dataset.x), y: Number(at.dataset.y) }], at.textContent ?? "");
    screen.chronicleSelectedId = undefined;
    rerender();
    deps.renderHud();
    return true;
  }
  const figure = target.closest<HTMLElement>("[data-v2-headline-cards]");
  if (!figure) return false;
  const ids = JSON.parse(figure.dataset.v2HeadlineCards ?? "[]") as string[];
  const pressed = `${figure.dataset.v2HeadlineCards}|${figure.textContent}`;
  // The figures count every House, so a House filter that hides their rows comes off.
  if (screen.chronicleRival) {
    screen.chronicleRival = "";
    rerender();
  }
  // Pressed again beside the map: the next one. A row's own Show in between, or another figure, starts over.
  const again = !doc.body.classList.contains("hud-v2-compact") && last?.figure === pressed && last.card === screen.chronicleSelectedId;
  const stop = startChronicleRun(new Set(ids), again ? last?.card : undefined, doc);
  if (!stop) return true;
  chronicleRowShowClick(deps, stop, rerender);
  // The list is not scrolled to the row: the figure would leave the pointer, and the next press hit something else.
  last = { figure: pressed, card: screen.chronicleSelectedId };
  return true;
};
