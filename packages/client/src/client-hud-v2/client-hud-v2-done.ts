// The manpower orb's action button and the list its "I'm done" opens (docs/visit-as-a-turn.md §2.4). Markup only;
// client-hud-v2-done-runtime.ts works out what it shows. The recap that follows is client-visit-recap.ts.

import { faceIconSvg } from "./client-hud-v2-face-icons.js";
import { DONE_SUGGESTION_CAP, doneFace, doneKey, type DoneSuggestion } from "../client-visit-done/client-visit-done.js";

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Suggestions the button carries out on the map itself, having no one place to go. */
const MAP_KINDS: ReadonlySet<DoneSuggestion["kind"]> = new Set<DoneSuggestion["kind"]>(["explore", "expand", "beacon"]);

/** Where a suggestion goes, for the HUD's own click handler, and which one it is, so it counts as looked at. */
const goAttrs = (row: DoneSuggestion): string =>
  (row.focus ? ` data-hud-v2-focus-x="${row.focus.x}" data-hud-v2-focus-y="${row.focus.y}"${row.kind === "attack" ? " data-hud-v2-focus-attack" : ""}`
    : MAP_KINDS.has(row.kind) ? ` data-hud-v2-done="${row.kind}"`
    : row.open ? ` data-hud-v2-open="${esc(row.open)}"` : "") + ` data-hud-v2-done-next="${esc(doneKey(row))}"`;

/**
 * The button filling the middle of the manpower orb: the next thing to do, or "I'm done" once there is none to offer.
 * `lit`: nothing is left at all.
 */
export const doneFaceHtml = (next: DoneSuggestion | undefined, lit: boolean, open: boolean): string => {
  if (!next) return `<button type="button" class="hud-v2-face hud-v2-face-done${lit ? " hud-v2-face-lit" : ""}" data-hud-v2-done="press" aria-haspopup="dialog" aria-expanded="${open}" aria-label="I'm done${lit ? ": nothing left to do" : ""}"><span class="hud-v2-face-word">I'm done</span></button>`;
  const face = doneFace(next);
  return `<button type="button" class="hud-v2-face hud-v2-face-${face.icon}"${goAttrs(next)} aria-label="${esc(`${next.title}. ${next.sub}`)}" title="${esc(next.title)}">${faceIconSvg(face.icon)}<span class="hud-v2-face-word">${face.word}</span><span class="hud-v2-face-sub">${esc(face.sub)}</span></button>`;
};

const headHtml = (title: string): string =>
  `<div class="hud-v2-done-head"><h2 class="hud-v2-done-title">${title}</h2><button type="button" class="hud-v2-done-close" data-hud-v2-done="close" aria-label="Close">✕</button></div>`;

const GO_LABEL: Readonly<Record<string, string>> = { towns: "Towns", manifest: "Manifest", afc: "AFC" };

const suggestionHtml = (row: DoneSuggestion): string => {
  const go = row.focus ? "Show" : row.kind === "explore" ? "Explore" : row.kind === "expand" ? "Map" : row.kind === "beacon" ? "Place" : GO_LABEL[row.open ?? ""] ?? "Open";
  return `<button type="button" class="v2c-agenda-row hud-v2-done-row hud-v2-done-${row.kind.replace(/_/g, "-")}"${goAttrs(row)}><span class="v2c-agenda-text"><span class="v2c-agenda-title">${esc(row.title)}</span><span class="v2c-agenda-sub">${esc(row.sub)}</span></span><span class="v2c-agenda-go" aria-hidden="true">${esc(go)} ›</span></button>`;
};

export const doneSuggestionsHtml = (rows: readonly DoneSuggestion[], manpower: number): string =>
  `${headHtml("Before you go")}<p class="hud-v2-done-left"><b>${Math.floor(manpower).toLocaleString("en-US")}</b> manpower left</p>${rows.slice(0, DONE_SUGGESTION_CAP).map(suggestionHtml).join("")}${rows.length > DONE_SUGGESTION_CAP ? `<p class="hud-v2-done-unspent">+${rows.length - DONE_SUGGESTION_CAP} more</p>` : ""}<button type="button" class="hud-v2-done-anyway" data-hud-v2-done="anyway">I'm done anyway</button>`;
