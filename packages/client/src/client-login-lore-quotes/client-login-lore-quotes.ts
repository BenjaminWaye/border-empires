// In-world quotes shown under the map-loading overlay while a player waits to
// get into the game. Every line is either quoted verbatim from canon
// (docs/lore/duke-memoir.md, the Writ of Sectors in docs/lore/galactic-lore.md
// §2) or a short in-world line that restates established canon (§1-§4) and
// adds no new fact. A quote is read alone, so it must make sense without the
// passage around it. The memoir quotes are checked against the memoir text in
// the test beside this file, so editing the memoir can't silently drift them.
// The Godot client keeps the same list in apps/godot-client/scripts/flow_lore.gd.
import type { MapLoadingView } from "../client-map-loading-view/client-map-loading-view.js";

export type LoginLoreQuote = {
  text: string;
  source: string;
};

const SABLE = "Duke Alvra Sable, The Sable Recollections";

export const LOGIN_LORE_QUOTES: readonly LoginLoreQuote[] = [
  { text: "To hold nothing is to owe everything.", source: "The Writ of Sectors" },
  { text: "The Court had decided it was time for another game.", source: SABLE },
  { text: "Everything you hold starts, from the moment you hold it, to attract attention you did not ask for.", source: SABLE },
  { text: "A Duke's debts are never called paid. Only refinanced.", source: SABLE },
  { text: "I did not seek a coalition. My accountant built one for me.", source: SABLE },
  { text: "Other Dukes stopped congratulating me and started asking careful questions about my intentions.", source: SABLE },
  { text: "The Bleed does not hate you. It does not know you exist.", source: SABLE },
  { text: "The Court forgot us for generations. Now it wants us back.", source: "A town elder beyond the Core" },
  { text: "Burn fuel. Aether is what brings the Wardens.", source: "A mechanic beyond the Core" },
  { text: "The Houses came to win a world. We were already living on it.", source: "A farmer beyond the Core" },
  { text: "They call it opening a Sector. We called it home.", source: "A harbour master beyond the Core" },
  { text: "We were ordered to disband. We refused.", source: "A soldier in an Insurgent camp" },
  { text: "Crystal is aether asleep in the rock. Refining wakes it.", source: "House refinery manual" },
  { text: "The World Engine crossed the stars in seconds. We lost it fighting over who should own it.", source: "Court histories" },
  { text: "The Wardens were built to hunt the Bleed. Then they turned on everything built with aether.", source: "Court histories" }
];

// Same seed, same quote.
export const pickLoginLoreQuote = (seed: number): LoginLoreQuote => {
  const count = LOGIN_LORE_QUOTES.length;
  const index = Number.isFinite(seed) ? ((Math.floor(Math.abs(seed)) % count) + count) % count : 0;
  return LOGIN_LORE_QUOTES[index] ?? LOGIN_LORE_QUOTES[0]!;
};

// One quote per page load. The overlay re-renders every frame, and the
// client resets mapLoadStartedAt several times during a single login (socket
// open, init, auth retry), so seeding from that would swap the quote while
// the player is reading it.
let pageQuoteSeed: number | null = null;
export const pageLoginLoreQuoteSeed = (): number => {
  pageQuoteSeed ??= Date.now();
  return pageQuoteSeed;
};

type MapLoadingCopyElements = {
  mapLoadingOverlayEl: HTMLElement;
  mapLoadingTitleEl: HTMLElement;
  mapLoadingMetaEl: HTMLElement;
};

// Fills a <figure> holding a <blockquote> and a <figcaption>, or hides it.
// Shared by the sign-in loading card and the in-game map-loading overlay.
export const renderLoreQuoteFigure = (figureEl: HTMLElement, quote: LoginLoreQuote | null): void => {
  figureEl.hidden = quote === null;
  if (!quote) return;
  const textEl = figureEl.querySelector<HTMLElement>("blockquote");
  const sourceEl = figureEl.querySelector<HTMLElement>("figcaption");
  if (textEl && textEl.textContent !== quote.text) textEl.textContent = quote.text;
  if (sourceEl && sourceEl.textContent !== quote.source) sourceEl.textContent = quote.source;
};

export const renderMapLoadingCopy = (dom: MapLoadingCopyElements, view: MapLoadingView, seed: number = pageLoginLoreQuoteSeed()): void => {
  dom.mapLoadingTitleEl.textContent = view.title;
  dom.mapLoadingMetaEl.textContent = view.meta;
  const quoteEl = dom.mapLoadingOverlayEl.querySelector<HTMLElement>("#map-loading-quote");
  // The quote stays for the whole load, warnings and recovery buttons included.
  if (quoteEl) renderLoreQuoteFigure(quoteEl, pickLoginLoreQuote(seed));
};
