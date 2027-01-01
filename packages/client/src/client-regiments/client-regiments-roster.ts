// A flag's regiments drawn as units (owner 2026-12-27: "It says 100 - 100 - 100 that is not a very [good] way to display
// the strength of each regiment"). Each regiment is a tile with a pennant and a health bar; its number shows only when it
// is hurt. In the Flag menu, regiments marching to the flag or training for it follow as dashed tiles with their
// countdown. The Flags list and the Manpower panel use the small version: one bar per regiment.
import { REGIMENT_RANKS, REGIMENT_SIZE, REGIMENT_TRAIN_MS, ordinal, regimentMarchMs, regimentRank, winsToNextRank, type FlagRegiment, type MusterState, type RegimentState } from "@border-empires/shared";
import { onTheWayTo, refillingFor, trainingFor } from "./client-regiments-flag-actions.js";
import { regimentTimeLeft } from "./client-regiments-time.js";
import "./client-regiments-roster.css";

type FlagKeep = Partial<Pick<MusterState, "keepRegiments" | "awaitingOrders" | "marchStopped">>;
type Sized = Pick<FlagRegiment, "size">;

/** Tiles drawn before "+N". */
const MAX_TILES = 12;

const wholeSize = (regiment: Sized): number => Math.max(0, Math.min(REGIMENT_SIZE, Math.round(regiment.size)));

/** How a regiment's bar is coloured: whole or lightly hurt, worn, or nearly gone. */
export const regimentHealthTone = (regiment: Sized): "good" | "worn" | "low" => {
  const share = wholeSize(regiment) / REGIMENT_SIZE;
  return share > 0.7 ? "good" : share > 0.35 ? "worn" : "low";
};

const strengthLabel = (regiment: Sized): string => {
  const size = wholeSize(regiment);
  return size >= REGIMENT_SIZE ? "Full strength" : `${size} of ${REGIMENT_SIZE} strength`;
};

/** One regiment's health bar; its strength in words is the tooltip and the screen reader's label. */
export const regimentBarHtml = (regiment: Sized): string =>
  `<span class="regiment-bar regiment-${regimentHealthTone(regiment)}" role="img" aria-label="${strengthLabel(regiment)}" title="${strengthLabel(regiment)}"><span style="width:${(wholeSize(regiment) / REGIMENT_SIZE) * 100}%"></span></span>`;

/** The mark a regiment goes by: in the roster and on the Build list. */
export const PENNANT = `<svg class="regiment-pennant" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2v16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M6.5 3h10l-3 3.5 3 3.5h-10z" fill="currentColor"/></svg>`;

type Ranked = Pick<FlagRegiment, "size" | "wins" | "no">;

/** One star for a Veteran, two for an Elite; "" for recruits. */
const starsOf = (wins: number | undefined): string => "★".repeat(REGIMENT_RANKS.indexOf(regimentRank(wins)));

/** "3rd Regiment · Veteran · 4 battles won, 4 more for Elite · Full strength". */
export const regimentRecordText = (regiment: Ranked): string => {
  const wins = regiment.wins ?? 0;
  const next = winsToNextRank(wins);
  return [
    regiment.no ? `${ordinal(regiment.no)} Regiment` : "Regiment",
    regimentRank(wins).name,
    `${wins} battle${wins === 1 ? "" : "s"} won${next ? `, ${next.wins} more for ${next.rank.name}` : ""}`,
    strengthLabel(regiment)
  ].join(" · ");
};

/** One chip per regiment on the Regiments page: its number, stars, wins and health. */
export const regimentRecordsHtml = (regiments: readonly Ranked[]): string =>
  regiments.length === 0
    ? ""
    : `<span class="regiment-records" role="list">${regiments
        .map((regiment) => {
          const wins = regiment.wins ?? 0;
          const stars = starsOf(wins);
          return `<span class="regiment-record" role="listitem" title="${regimentRecordText(regiment)}">${regiment.no ? ordinal(regiment.no) : PENNANT}${stars ? `<span class="regiment-stars">${stars}</span>` : ""}${regimentBarHtml(regiment)}${wins > 0 ? `<small>${wins} won</small>` : ""}</span>`;
        })
        .join("")}</span>`;

/** "3 battles won: Veteran ★, 10% stronger · 8: Elite ★★, 20%". */
export const REGIMENT_RANKS_NOTE = REGIMENT_RANKS.slice(1)
  .map((rank, i) => `${rank.wins}${i === 0 ? " battles won" : ""}: ${rank.name} ${"★".repeat(i + 1)}, ${Math.round((rank.mult - 1) * 100)}%${i === 0 ? " stronger" : ""}`)
  .join(" · ");

const tileHtml = (regiment: Ranked): string => {
  const hurt = wholeSize(regiment) < REGIMENT_SIZE;
  const stars = starsOf(regiment.wins);
  return `<span class="regiment-tile" role="listitem" title="${regimentRecordText(regiment)}">${stars ? `<span class="regiment-stars">${stars}</span>` : PENNANT}${regimentBarHtml(regiment)}${hurt ? `<span class="regiment-tile-note" aria-hidden="true">${wholeSize(regiment)}</span>` : ""}</span>`;
};

const comingTileHtml = (word: "Marching" | "Training", leftMs: number): string => {
  const left = regimentTimeLeft(leftMs);
  return `<span class="regiment-tile regiment-tile-coming" role="listitem" title="${word === "Marching" ? `Marching here, arrives in ${left}` : `Training for this flag, ready in ${left}`}">${PENNANT}<span class="regiment-tile-word">${word}</span><span class="regiment-tile-note">${left}</span></span>`;
};

/** Until a regiment the flag sent home is back: the rest of its walk, its refill, and the walk here. */
const backInMs = (regiment: RegimentState, flag: { x: number; y: number }, now: number): number =>
  (regiment.status === "MARCHING" ? Math.max(0, (regiment.arrivesAt ?? now) - now) : 0) +
  (Math.max(0, REGIMENT_SIZE - regiment.size) / REGIMENT_SIZE) * REGIMENT_TRAIN_MS + regimentMarchMs(regiment.homeX, regiment.homeY, flag.x, flag.y);

/** A regiment the flag sent home to refill; `backMs` undefined while the pool can't pay for it. */
const refillingTileHtml = (regiment: Sized, backMs: number | undefined): string => {
  const left = backMs === undefined ? undefined : regimentTimeLeft(backMs);
  return `<span class="regiment-tile regiment-tile-coming" role="listitem" title="${left ? `Refilling at home, back in about ${left}` : "Refilling at home as manpower allows, then comes back"}">${PENNANT}${regimentBarHtml(regiment)}<span class="regiment-tile-word">Refilling</span>${left ? `<span class="regiment-tile-note">${left}</span>` : ""}</span>`;
};

/** "Keeps 3 · replaces losses for 100 MP each": the flag trains them by itself (six-player playtest 2026-12-29, pt-explorer). */
/** Not while more are here or coming: "Keeps 2" in a march of four read as an attack with half (2027-01-04, pt-techtree). */
const keepNoteHtml = ({ keepRegiments, awaitingOrders, marchStopped }: FlagKeep, count: number): string =>
  keepRegiments && count <= keepRegiments && !awaitingOrders && !marchStopped ? `<span class="regiment-keep">Keeps ${keepRegiments} · replaces losses for ${REGIMENT_SIZE} MP each</span>` : "";

/** The Flag menu's roster: the regiments standing here, then the ones coming. "" when there are none. `now` is server time; `manpower` the pool that refills them. */
export const flagRosterHtml = (flag: { x: number; y: number; regiments?: readonly FlagRegiment[] | undefined } & FlagKeep, now: number, manpower = 0): string => {
  const refilling = refillingFor(flag);
  const payable = manpower >= refilling.reduce((sum, regiment) => sum + Math.max(0, REGIMENT_SIZE - regiment.size), 0);
  const tiles = [
    ...(flag.regiments ?? []).map(tileHtml),
    ...onTheWayTo(flag).map((regiment) => comingTileHtml("Marching", (regiment.arrivesAt ?? now) - now)),
    ...trainingFor(flag).map((regiment) => comingTileHtml("Training", (regiment.readyAt ?? now) - now)),
    ...refilling.map((regiment) => refillingTileHtml(regiment, payable ? backInMs(regiment, flag, now) : undefined))
  ];
  if (tiles.length === 0) return "";
  const more = tiles.length > MAX_TILES ? `<span class="regiment-more">+${tiles.length - MAX_TILES}</span>` : "";
  return `<div class="regiment-roster" role="list" aria-label="Regiments">${tiles.slice(0, MAX_TILES).join("")}${more}${keepNoteHtml(flag, tiles.length)}</div>`;
};

/** The small version for a list row: one bar per regiment. "" with none. */
export const regimentBarsHtml = (regiments: readonly Sized[] | undefined): string => {
  if (!regiments?.length) return "";
  const more = regiments.length > MAX_TILES ? `<span class="regiment-more">+${regiments.length - MAX_TILES}</span>` : "";
  return `<span class="regiment-bars">${regiments.slice(0, MAX_TILES).map(regimentBarHtml).join("")}${more}</span>`;
};
