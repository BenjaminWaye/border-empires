// The Regiments screen: every regiment of your House in one place. Six-player playtest 2026-12-29: two of six couldn't
// find theirs the next day. Rebuilt after a UX review (owner 2027-01-01: "takes too long time to understand this page"):
// counts, what is wrong, the one next step, the armies out, then the homes. Opened from the tracker's Regiments row and
// the Manpower panel. Send and Train are the commands the town's own card and Build list send.
import { REGIMENT_PLAYER_MAX, REGIMENT_SIZE, type RegimentState } from "@border-empires/shared";
import { battlePlace } from "../client-battle-banner/client-battle-place.js";
import { openMarchTo } from "../client-march-interaction/client-march-interaction.js";
import { marchTargetsCached } from "../client-march-targets/client-march-targets.js";
import { requestTargetOdds } from "../client-march-targets/client-target-odds.js";
import { regimentBattleMarkerLabel } from "../client-regiments/client-regiments-battle-alerts.js";
import { onTheWayTo, trainingFor } from "../client-regiments/client-regiments-flag-actions.js";
import { regimentRecordsHtml } from "../client-regiments/client-regiments-roster.js";
import { clientRegiments, regimentsAreUnpaid } from "../client-regiments/client-regiments-state.js";
import { regimentTimeLeft } from "../client-regiments/client-regiments-time.js";
import { WORN_BELOW, armyStrengthShare } from "../client-regiments/client-regiments-worn.js";
import { writeHtml, type HudV2Deps } from "./client-hud-v2-context.js";
import { focusTileAndOpenMenu } from "./client-hud-v2-focus-tile.js";
import { marchFrom, nextStep, readyToMarch } from "./client-hud-v2-regiments-next.js";
import { esc, regimentsOverview, type Home, type OwnFlag, type Overview, type RegimentsScreenState } from "./client-hud-v2-regiments-overview.js";
import "./client-hud-v2-regiments.css";

export { regimentsEntryHtml, regimentsLine, regimentsOverview, regimentsSummaryText } from "./client-hud-v2-regiments-overview.js";

/** A countdown to a server time, filled in after the page is written, so it never replaces a button under a finger. */
const endsIn = (at: number | undefined): string => (at === undefined ? "" : `<span data-v2r-ends="${at}"></span>`);

const fillCountdowns = (root: ParentNode, serverNow: number): void => {
  root.querySelectorAll<HTMLElement>("[data-v2r-ends]").forEach((el) => {
    const text = regimentTimeLeft(Number(el.dataset.v2rEnds) - serverNow);
    if (el.textContent !== text) el.textContent = text;
  });
};

/** A row that opens its tile. Coordinates only where two share a name. */
const placeRow = (at: { x: number; y: number }, label: string, twin: boolean, amount: string, warn = false, subHtml = ""): string =>
  `<button type="button" class="v2r-place" data-v2-regiments-show="${at.x},${at.y}"><span class="v2r-name">${esc(label)}${twin ? ` <small>(${at.x}, ${at.y})</small>` : ""}${subHtml ? `<span class="v2r-sub">${subHtml}</span>` : ""}</span><span class="v2r-amt${warn ? " v2r-warn" : ""}">${amount} ›</span></button>`;

const countHtml = (count: number, word: string, note = ""): string => `<div class="v2r-count${count === 0 ? " v2r-count-none" : ""}"><strong>${count}</strong><span>${word}</span><small>${note}</small></div>`;

const countsHtml = (all: Overview): string =>
  `<div class="v2r-counts">${countHtml(all.ready, "Ready")}${countHtml(all.onFlags + all.marching.length, "Out")}${countHtml(all.training.length, "Training", `${all.training.length > 1 ? "next " : ""}${endsIn(all.training[0]?.readyAt)}`)}${countHtml(all.refilling, "Healing")}</div>`;

/** The army's newest fight: its card waits behind this page, and two players learned of their win minutes later (round 21, pt-techtree and pt-explorer). */
const lastBattleHtml = (state: RegimentsScreenState): string => {
  const battle = clientRegiments()?.battles[0];
  if (!battle) return "";
  const tile = state.tiles.get(`${battle.x},${battle.y}`);
  const place = (tile && battlePlace(tile)) || `(${battle.x}, ${battle.y})`;
  return `<button type="button" class="v2r-place v2r-last-battle" data-v2-regiments-show="${battle.x},${battle.y}"><span class="v2r-name">${esc(regimentBattleMarkerLabel(battle))}</span><span class="v2r-amt">${esc(place)} ›</span></button>`;
};

/** They train one at a time: "6 training · 47s" was read as all six ready in 47 seconds (round 21, pt-warlord). */
const trainingText = (training: readonly RegimentState[]): string => `${training.length} training · ${training.length > 1 ? "next " : ""}${endsIn(training[0]!.readyAt)}`;

const homeHtml = (home: Home, all: Overview, manpower: number): string => {
  const count = (status: RegimentState["status"]): number => home.here.filter((r) => r.status === status).length;
  const waiting = home.here.filter((r) => r.status === "STATIONED");
  const healing = waiting.filter((r) => r.size < REGIMENT_SIZE).length;
  const training = home.here.filter((r) => r.status === "TRAINING").sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0));
  const away = count("MARCHING") + home.held - home.here.length;
  const words = [
    waiting.length - healing > 0 ? `${waiting.length - healing} ready` : "",
    healing > 0 ? `${healing} healing` : "",
    away > 0 ? `${away} out` : "",
    training.length > 0 ? trainingText(training) : ""
  ].filter(Boolean).join(" · ");
  const full = home.held >= home.capacity;
  const room = home.active && !full && all.total < REGIMENT_PLAYER_MAX;
  const train = room ? `<button type="button" class="v2r-btn" data-v2-regiments-train="${home.x},${home.y}"${manpower < REGIMENT_SIZE ? " disabled" : ""}>Train · ${REGIMENT_SIZE} MP</button>` : "";
  const twin = all.homes.some((other) => other !== home && other.label === home.label);
  // A whole regiment without a star is only a number: the town's own card lists those.
  const notable = waiting.filter((r) => r.size < REGIMENT_SIZE || (r.wins ?? 0) > 0);
  return `<li class="v2r-item"><div class="v2r-send">${placeRow(home, home.label, twin, `${home.held}/${home.capacity}${full ? " full" : ""}`, false, words || (home.active ? "Empty" : "Inactive"))}${train}</div>${regimentRecordsHtml(notable)}</li>`;
};

/** The one thing to know about an army; the first that holds. */
const flagState = (flag: OwnFlag, reach: ReadonlySet<string> | undefined): { text: string; warn: boolean } => {
  const share = armyStrengthShare(flag.regiments);
  const coming = onTheWayTo(flag);
  const training = trainingFor(flag);
  if (flag.fighting) return { text: "Fighting", warn: false };
  if (reach && share < 1 && !reach.has(`${flag.x},${flag.y}`)) return { text: "Out of supply", warn: true };
  if (share < WORN_BELOW) return { text: `Worn ${Math.round(share * 100)}%`, warn: true };
  if (coming[0]) return { text: `${coming.length} coming · ${endsIn(coming[0].arrivesAt)}`, warn: false };
  if (training[0]) return { text: trainingText(training), warn: false };
  if (flag.regiments.length === 0) return { text: "No regiments", warn: true };
  return flag.idle ? { text: "Idle", warn: true } : { text: `${flag.regiments.length}`, warn: false };
};

const flagHtml = (flag: OwnFlag, all: Overview, reach: ReadonlySet<string> | undefined): string => {
  const { text, warn } = flagState(flag, reach);
  const twin = all.flags.some((other) => other !== flag && other.order === flag.order);
  // The strongest first.
  const ready = readyToMarch(all).sort((a, b) => b.size - a.size);
  const call = ready.length > 0 ? `<button type="button" class="v2r-btn" data-v2-regiments-send="${esc(ready.map((r) => r.id).join(","))}" data-target-key="${flag.x},${flag.y}">Call ${ready.length}</button>` : "";
  const chips = regimentRecordsHtml(flag.regiments);
  return `<li class="v2r-item">${placeRow(flag, `⚑ ${flag.order}`, twin, text, warn)}${chips || call ? `<div class="v2r-send"><span class="v2r-to">${chips}</span>${call}</div>` : ""}</li>`;
};

/** The odds on the targets come from the server; its answer redraws the page. */
const askTargetOdds = ({ state, sendGameMessage }: Pick<HudV2Deps, "state" | "sendGameMessage">, nowMs: number): void => {
  const all = regimentsOverview(state);
  const { idle, home } = all ? marchFrom(all) : { idle: undefined, home: undefined };
  const from = idle ?? home;
  if (from && state.playerNames) requestTargetOdds(from, marchTargetsCached(state, from, nowMs), sendGameMessage, nowMs);
};

const section = (title: string, rows: string): string => (rows ? `<h3 class="v2r-h">${title}</h3><ul class="v2r-list">${rows}</ul>` : "");

/** The screen's parts, each rewritten only when it changed. */
export const regimentsScreenParts = (state: RegimentsScreenState, nowMs = Date.now()): { head: string; counts: string; alert: string; next: string; flags: string; homes: string; also: string } => {
  const all = regimentsOverview(state);
  if (!all) return { head: "", counts: "", alert: "", next: "", flags: "", homes: `<p class="v2r-empty">No regiments here</p>`, also: "" };
  const { next, also } = nextStep(state, all, nowMs);
  return {
    head: `<strong>${all.total}</strong> of ${all.capacity}`,
    counts: (all.total > 0 ? countsHtml(all) : "") + lastBattleHtml(state),
    alert: regimentsAreUnpaid() ? `<p class="v2r-alert">! Out of coin · can't attack</p>` : "",
    next: next ? `<h3 class="v2r-h">Next</h3>${next}` : "",
    flags: section("Flags", all.flags.map((flag) => flagHtml(flag, all, state.serverReach)).join("")),
    homes: section("Homes", all.homes.map((home) => homeHtml(home, all, state.manpower)).join("")),
    also: section("Also near", also)
  };
};

// Nothing that comes and goes stands above a Train button except the next step: training one moved the homes under the
// next tap (playtest 2026-12-30, pt-predator trained one at the wrong home).
const BODY = `<div class="v2r" data-v2-scroll="regiments"><div id="v2r-counts"></div><div id="v2r-alert"></div><div id="v2r-next"></div><div id="v2r-flags"></div><div id="v2r-homes"></div><div id="v2r-also"></div></div>`;

export const renderRegimentsScreen = (deps: Pick<HudV2Deps, "state" | "sendGameMessage">, nowMs = Date.now()): void => {
  askTargetOdds(deps, nowMs);
  const { head, ...parts } = regimentsScreenParts(deps.state, nowMs);
  writeHtml("v2s-body", BODY);
  writeHtml("v2s-head-right", `<span class="v2r-head">${head}</span>`);
  for (const [name, html] of Object.entries(parts)) writeHtml(`v2r-${name}`, html);
  const body = document.getElementById("v2s-body");
  if (body) fillCountdowns(body, nowMs + (clientRegiments()?.clockOffsetMs ?? 0));
};

const pointOf = (key: string | undefined): { x: number; y: number } | undefined => {
  const [x, y] = (key ?? "").split(",").map(Number);
  return Number.isInteger(x) && Number.isInteger(y) ? { x: x!, y: y! } : undefined;
};

/**
 * Longer than a slow answer: at 4 seconds the button went back to "Train · 100 MP" before the regiment showed, read as a
 * failed tap and was pressed again for one more (six-player playtest 2027-01-06, pt-warlord).
 */
export const PRESSED_MS = 12_000;
/** Says a tap was taken until the server's answer redraws the page; a refused one gets its button back. */
const showPressed = (button: HTMLButtonElement, text: string): void => {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = text;
  setTimeout(() => {
    button.disabled = false;
    button.textContent = label;
  }, PRESSED_MS);
};

/** Clicks on the screen; `close` goes back to the map. */
export const regimentsClick = (deps: HudV2Deps, target: Element, close: () => void): boolean => {
  const send = target.closest<HTMLButtonElement>("[data-v2-regiments-send]");
  const to = pointOf(send?.dataset.targetKey);
  if (send && to) {
    if (send.disabled) return true;
    showPressed(send, "Sending…");
    for (const regimentId of (send.dataset.v2RegimentsSend ?? "").split(",").filter(Boolean)) deps.sendGameMessage({ type: "SEND_REGIMENT", regimentId, ...to }, "Finish sign-in before sending regiments.");
    return true;
  }
  const train = target.closest<HTMLButtonElement>("[data-v2-regiments-train]");
  const at = pointOf(train?.dataset.v2RegimentsTrain);
  if (train && at) {
    if (train.disabled) return true;
    showPressed(train, "Training…");
    deps.sendGameMessage({ type: "TRAIN_REGIMENT", ...at }, "Finish sign-in before training regiments.");
    return true;
  }
  const march = target.closest<HTMLElement>("[data-v2-regiments-march]");
  const marchFrom = pointOf(march?.dataset.v2RegimentsMarch);
  const marchTo = pointOf(march?.dataset.targetKey);
  if (marchFrom && marchTo) {
    close();
    openMarchTo(marchFrom, marchTo);
    return true;
  }
  const show = pointOf(target.closest<HTMLElement>("[data-v2-regiments-show]")?.dataset.v2RegimentsShow);
  if (!show) return false;
  close();
  focusTileAndOpenMenu(deps, show.x, show.y);
  return true;
};
