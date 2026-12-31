// The full-screen recap "I'm done" ends on (docs/visit-as-a-turn.md §2.4): what came of this visit as big figures, when
// to come back, and a way out of the game. Markup only; client-hud-v2-done-runtime.ts decides when it shows.

import type { CloseKind } from "./client-close-game.js";
import type { VisitForecast } from "../client-visit-forecast/client-visit-forecast.js";
import { formatAhead } from "../client-visit-forecast/client-visit-forecast.js";

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const HOUR = 3_600_000;

/** The headline's time: whole hours ("2h" for 2h 54m), whole days past a day. The exact time is on the line below it. */
export const headlineAhead = (ms: number): string => {
  if (ms < HOUR) return formatAhead(ms);
  const hours = Math.floor(ms / HOUR);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
};

export type RecapStat = { sign: string; value: number; label: string; loss: boolean };

/** "+271 tiles" → a figure and its words. visitResults writes every line this way. */
export const recapStats = (results: readonly string[]): RecapStat[] => {
  const stats = results.flatMap((line): RecapStat[] => {
    const match = /^([+−]?)([\d,]+) (.+)$/.exec(line);
    if (!match) return [];
    const [, sign = "", digits = "", label = ""] = match;
    return [{ sign, value: Number(digits.replace(/,/g, "")), label, loss: sign === "−" || / lost$/.test(label) }];
  });
  return [...stats.filter((stat) => !stat.loss), ...stats.filter((stat) => stat.loss)];
};

/** The visit in a few words, from the best thing in it. No boast over a visit that lost more than it took. */
export const recapTitle = (stats: readonly RecapStat[]): string => {
  const has = (label: RegExp): boolean => stats.some((stat) => !stat.loss && label.test(stat.label));
  const net = (gained: RegExp, lost: RegExp): number => stats.reduce((sum, stat) =>
    sum + (stat.loss ? (lost.test(stat.label) ? -stat.value : 0) : gained.test(stat.label) ? stat.value : 0), 0);
  const towns = net(/^towns? taken$/, /^towns? lost$/);
  const tiles = net(/^tiles?$/, /^tiles?$/);
  if (towns < 0 || (towns === 0 && tiles < 0)) return stats.some((stat) => !stat.loss) ? "Hard fought" : "Until next time";
  if (towns > 0) return "Conqueror";
  if (has(/^attacks? won$/)) return "Victorious";
  if (tiles > 0) return "A bigger empire";
  if (has(/^built$|^towns? upgraded$|^Manifests?$/)) return "A stronger empire";
  return stats.some((stat) => !stat.loss) ? "Well played" : "Until next time";
};

export const RECAP_AHEAD_CAP = 3;
const EMBERS = 14;

export type RecapInput = {
  forecast: VisitForecast;
  /** This visit's results; undefined while they load. */
  results: readonly string[] | undefined;
  manpower: number;
  close: CloseKind;
  /** The browser refused to close the tab. */
  closeBlocked: boolean;
};

const statHtml = (stat: RecapStat, index: number): string => {
  const figure = `${stat.sign}${stat.value.toLocaleString("en-US")}`;
  return `<li class="hud-v2-recap-stat${stat.loss ? " hud-v2-recap-loss" : ""}${figure.length > 7 ? " hud-v2-recap-long" : ""}" style="--i:${index}"><b data-recap-count="${stat.value}" data-recap-sign="${stat.sign}">${figure}</b><span>${esc(stat.label)}</span></li>`;
};

const CLOSE_LABEL = { app: "Close app", tab: "Close tab" } as const;

const exitHtml = (close: CloseKind, blocked: boolean): string => {
  if (close === "swipe") return `<p class="hud-v2-recap-note">Swipe up to close the app</p>`;
  if (blocked) return `<p class="hud-v2-recap-note" role="status">Your browser won't let the game close this tab. You can close it now.</p>`;
  return `<button type="button" class="hud-v2-recap-exit" data-hud-v2-done="exit">${CLOSE_LABEL[close]}</button>`;
};

export const recapHtml = (input: RecapInput): string => {
  const { forecast, results } = input;
  const stats = recapStats(results ?? []);
  const back = forecast.returnIn;
  const nextUp = back ? forecast.items.find((item) => item.inMs === back.inMs) : undefined;
  const rest = forecast.items.filter((item) => item !== nextUp);
  const more = rest.length - RECAP_AHEAD_CAP;
  const left = Math.floor(input.manpower);
  const embers = Array.from({ length: EMBERS }, (_, i) => `<i style="--x:${(i * 37 + 5) % 100};--d:${(i * 7) % 10}"></i>`).join("");
  return [
    `<div class="hud-v2-recap-sky" aria-hidden="true"><div class="hud-v2-recap-rays"></div>${embers}</div>`,
    `<div class="hud-v2-recap-body">`,
    `<div class="hud-v2-recap-top"><p class="hud-v2-recap-eyebrow">This visit</p><h2 class="hud-v2-recap-title">${results ? recapTitle(stats) : "&nbsp;"}</h2></div>`,
    `<ul class="hud-v2-recap-stats">${stats.map(statHtml).join("")}</ul>`,
    `<div class="hud-v2-recap-back"><p class="hud-v2-recap-see">See you ${back ? `in ${headlineAhead(back.inMs)}` : "soon"}</p>${nextUp ? `<p>${esc(nextUp.text)}</p>` : ""}</div>`,
    `<div class="hud-v2-recap-ahead">${rest.length > 0 ? `<h3>While you are away</h3><ul>${rest.slice(0, RECAP_AHEAD_CAP).map((item) => `<li>${esc(item.text)}</li>`).join("")}</ul>` : ""}${more > 0 ? `<button type="button" class="hud-v2-recap-more" data-hud-v2-done="ahead">+${more} more ›</button>` : ""}</div>`,
    `<p class="hud-v2-recap-left">${left > 0 ? `<b>${left.toLocaleString("en-US")}</b> manpower unspent` : ""}</p>`,
    `</div>`,
    `<div class="hud-v2-recap-foot">${exitHtml(input.close, input.closeBlocked)}<button type="button" class="hud-v2-recap-stay" data-hud-v2-done="close">Keep playing</button></div>`
  ].join("");
};

const COUNT_MS = 1_100;

/** Runs the figures up from zero, each a little after the one before. Every frame ends on the real number. */
export const countUp = (root: HTMLElement): void => {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const figures = Array.from(root.querySelectorAll<HTMLElement>("[data-recap-count]"));
  const start = Date.now();
  const step = (): void => {
    let running = false;
    figures.forEach((el, index) => {
      if (!el.isConnected) return;
      const t = Math.min(1, Math.max(0, (Date.now() - start - 250 - index * 140) / COUNT_MS));
      const value = Math.round(Number(el.dataset.recapCount) * (1 - (1 - t) ** 3));
      el.textContent = `${el.dataset.recapSign ?? ""}${value.toLocaleString("en-US")}`;
      if (t < 1) running = true;
    });
    if (running) requestAnimationFrame(step);
  };
  if (figures.length > 0) step();
};
