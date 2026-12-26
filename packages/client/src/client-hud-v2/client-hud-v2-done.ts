// The "I'm done" lamp on the manpower orb and the sheet it opens (docs/visit-as-a-turn.md §2.4). Markup only;
// client-hud-v2-done-runtime.ts works out what it shows.

import { doneCrownSvg } from "./client-hud-v2-done-crown.js";
import { formatAhead, type VisitForecast } from "../client-visit-forecast/client-visit-forecast.js";
import type { DoneSuggestion } from "../client-visit-done/client-visit-done.js";

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Lit once nothing is left to do; dark, but still pressable, while something is. */
export const doneLampHtml = (lit: boolean, open: boolean, compact = false): string =>
  `<button type="button" class="hud-v2-done-lamp${lit ? " hud-v2-done-lamp-lit" : ""}" data-hud-v2-done="press" aria-haspopup="dialog" aria-expanded="${open}" aria-label="I'm done${lit ? ": nothing left to do" : ""}">${doneCrownSvg(compact)}</button>`;

const headHtml = (title: string): string =>
  `<div class="hud-v2-done-head"><h2 class="hud-v2-done-title">${title}</h2><button type="button" class="hud-v2-done-close" data-hud-v2-done="close" aria-label="Close">✕</button></div>`;

const GO_LABEL: Readonly<Record<string, string>> = { towns: "Towns", manifest: "Manifest", afc: "AFC" };

const suggestionHtml = (row: DoneSuggestion): string => {
  const attr = row.foodFix ? " data-hud-v2-food-fix"
    : row.focus ? ` data-hud-v2-focus-x="${row.focus.x}" data-hud-v2-focus-y="${row.focus.y}"`
    : row.open ? ` data-hud-v2-open="${esc(row.open)}"` : "";
  const go = row.foodFix ? "Fix" : row.focus ? "Show" : GO_LABEL[row.open ?? ""] ?? "Open";
  return `<button type="button" class="v2c-agenda-row hud-v2-done-row hud-v2-done-${row.kind.replace(/_/g, "-")}"${attr}><span class="v2c-agenda-text"><span class="v2c-agenda-title">${esc(row.title)}</span><span class="v2c-agenda-sub">${esc(row.sub)}</span></span><span class="v2c-agenda-go" aria-hidden="true">${esc(go)} ›</span></button>`;
};

export const doneSuggestionsHtml = (rows: readonly DoneSuggestion[], manpower: number): string =>
  `${headHtml("Before you go")}<p class="hud-v2-done-left"><b>${Math.floor(manpower).toLocaleString("en-US")}</b> manpower left</p>${rows.map(suggestionHtml).join("")}<button type="button" class="hud-v2-done-anyway" data-hud-v2-done="anyway">I'm done anyway</button>`;

export const SIGN_OFF_AHEAD_CAP = 3;

export type SignOffInput = {
  forecast: VisitForecast;
  /** This visit's results; undefined while they load. */
  results: readonly string[] | undefined;
  manpower: number;
};

/** Things with a time come first in the forecast; orders without one follow. */
export const signOffHtml = (input: SignOffInput): string => {
  const { forecast, results } = input;
  const back = forecast.returnIn;
  const ahead = forecast.items.slice(0, SIGN_OFF_AHEAD_CAP).map((item) => `<li>${esc(item.text)}</li>`).join("");
  const more = forecast.items.length - SIGN_OFF_AHEAD_CAP;
  const left = Math.floor(input.manpower);
  return [
    headHtml(back ? `See you in ${formatAhead(back.inMs)}` : "See you soon"),
    back ? `<p class="hud-v2-done-left">When ${esc(back.reason)}</p>` : "",
    results && results.length > 0 ? `<div class="hud-v2-done-h">This visit</div><p class="hud-v2-done-results">${results.map(esc).join(" · ")}</p>` : "",
    ahead ? `<div class="hud-v2-done-h">While you are away</div><ul class="hud-v2-done-ahead">${ahead}</ul>${more > 0 ? `<button type="button" class="hud-v2-done-more" data-hud-v2-done="ahead">+${more} more ›</button>` : ""}` : "",
    left > 0 ? `<p class="hud-v2-done-unspent">${left.toLocaleString("en-US")} manpower unspent</p>` : ""
  ].join("");
};
