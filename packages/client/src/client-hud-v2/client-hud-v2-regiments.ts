// The Regiments screen: every regiment of your House in one place, with a button to send it. Six-player playtest
// 2026-12-29: two of six couldn't find theirs the next day ("One place that always shows my regiments: how many,
// where, resting or marching, with a button to send them"). Opened from the tracker's Regiments row and the Manpower
// panel. Its lists come from the server's REGIMENTS push and the map; Send and Train are the commands the town's own
// card and Build list send.
import { nearestRivalFrom, nearestRivalText, nearestRivalTooFar } from "../client-regiments/client-regiments-rival.js";
import { MUSTER_MARCH_MAX_DISTANCE_TILES, REGIMENT_PLAYER_MAX, REGIMENT_SIZE, homedRegimentCount, regimentHomeAt, regimentIsQueued, regimentMarchMs, regimentsAtTown, type FlagRegiment, type RegimentState } from "@border-empires/shared";
import { flagOrderName } from "../client-muster-orders/client-muster-order-name.js";
import { regimentsOnTheWayNote } from "../client-regiments/client-regiments-flag-actions.js";
import { regimentCountText } from "../client-regiments/client-regiments-flag-text.js";
import { ownFlagRegiments } from "../client-regiments/client-regiments-on-flag.js";
import { REGIMENT_RANKS_NOTE, regimentRecordsHtml } from "../client-regiments/client-regiments-roster.js";
import { isRegimentCampTarget } from "../client-regiments/client-regiments-attack-sheet.js";
import { clientRegiments } from "../client-regiments/client-regiments-state.js";
import { regimentTimeLeft } from "../client-regiments/client-regiments-time.js";
import type { ClientState } from "../client-state/client-state.js";
import { marchTargetsCached, nearestFartherTarget, targetRewardText, unreachableTargetText, type MarchTargetsState } from "../client-march-targets/client-march-targets.js";
import { requestTargetOdds, targetOddsText } from "../client-march-targets/client-target-odds.js";
import { noRegimentsLeftText } from "../client-battle-banner/client-army-notice.js";
import { UNEXPLORED_ON_THE_WAY } from "../client-march-arrival/client-march-arrival.js";
import { openMarchTo } from "../client-march-interaction/client-march-interaction.js";
import { writeHtml, type HudV2Deps } from "./client-hud-v2-context.js";
import { focusTileAndOpenMenu } from "./client-hud-v2-focus-tile.js";
import "./client-hud-v2-regiments.css";

type RegimentsScreenState = Pick<ClientState, "me" | "tiles" | "manpower"> & Partial<Pick<ClientState, "serverReach" | "attackPreviewCacheByKey" | "domainIds" | "launchFlagOrders"> & MarchTargetsState>;

/**
 * What the row says until there is one. Two of six players never raised any: "nothing on screen gave me a reason to"
 * (playtest 2026-12-29).
 */
const NO_REGIMENTS_YET = "None yet · 100 Ancillaries each, guard towns and take camps";
/** Send buttons per home: the nearest flags. */
const FLAGS_OFFERED = 3;

const esc = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Home = { x: number; y: number; label: string; capacity: number; active: boolean; held: number; here: RegimentState[] };
type OwnFlag = { x: number; y: number; order: string; idle: boolean; regiments: readonly FlagRegiment[] };
type Overview = { homes: Home[]; flags: OwnFlag[]; onFlags: number; ready: number; refilling: number; training: RegimentState[]; marching: RegimentState[]; total: number; capacity: number };

/** Everything the screen and the tracker's row say; undefined while regiments are off. */
export const regimentsOverview = (state: Pick<RegimentsScreenState, "me" | "tiles" | "launchFlagOrders">): Overview | undefined => {
  const store = clientRegiments();
  if (!store) return undefined;
  const onFlags = ownFlagRegiments(state);
  const homes: Home[] = [];
  const flags: OwnFlag[] = [];
  for (const tile of state.tiles.values()) {
    if (tile.muster?.ownerId === state.me) flags.push({ x: tile.x, y: tile.y, order: flagOrderName(state, tile), idle: tile.muster.mode === "HOLD" && tile.muster.focus !== "BORDER", regiments: tile.muster.regiments ?? [] });
    const home = regimentHomeAt(tile, state.me);
    if (!home || home.capacity <= 0) continue;
    const label = home.kind === "town" ? tile.town?.name ?? "Town" : home.kind === "afc" ? "AFC" : "Fort";
    homes.push({ x: tile.x, y: tile.y, label, capacity: home.capacity, active: home.active, held: homedRegimentCount(store.regiments, onFlags, tile.x, tile.y), here: regimentsAtTown(store.regiments, tile.x, tile.y) });
  }
  // Never by how many stand there: training one swapped two rows between a player's taps (playtest 2026-12-29).
  homes.sort((a, b) => b.capacity - a.capacity || a.x - b.x || a.y - b.y);
  const waiting = store.regiments.filter((r) => r.status === "STATIONED");
  const ready = waiting.filter((r) => r.size >= REGIMENT_SIZE && r.forFlagX === undefined).length;
  return {
    homes,
    flags,
    onFlags: onFlags.length,
    ready,
    refilling: waiting.length - ready,
    training: store.regiments.filter((r) => r.status === "TRAINING").sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0)),
    marching: store.regiments.filter((r) => r.status === "MARCHING").sort((a, b) => (a.arrivesAt ?? 0) - (b.arrivesAt ?? 0)),
    total: store.regiments.length + onFlags.length,
    capacity: Math.min(REGIMENT_PLAYER_MAX, homes.reduce((sum, home) => sum + home.capacity, 0))
  };
};

/** "3 ready · 2 on flags · 1 marching", or what to do with none. */
export const regimentsSummaryText = (all: Pick<Overview, "ready" | "refilling" | "onFlags" | "marching" | "training" | "total">): string =>
  all.total === 0
    ? noRegimentsLeftText() ?? "None yet"
    : [[all.ready, "ready"], [all.onFlags, "on flags"], [all.marching.length, "marching"], [all.training.length, "training"], [all.refilling, "refilling"]]
        .filter(([count]) => Number(count) > 0)
        .map(([count, word]) => `${count} ${count === 1 && word === "on flags" ? "on a flag" : word}`)
        .join(" · ");

/** Where your regiments are, for the Chronicle's "since you left" block; undefined with none. */
export const regimentsLine = (state: Pick<RegimentsScreenState, "me" | "tiles" | "launchFlagOrders">): string | undefined => {
  const all = regimentsOverview(state);
  if (!all || all.total === 0) return undefined;
  // Two stood on a flag whose march was over for a day, unnoticed (playtest 2026-12-29).
  const places = all.flags.filter((flag) => flag.regiments.length > 0).map((flag) => `${flag.idle ? "idle" : flag.regiments.length} at (${flag.x}, ${flag.y})`);
  return [regimentsSummaryText(all), ...places].join(" · ");
};

/** The tracker's row and the Manpower panel's button that open the screen; "" while regiments are off or nowhere to train one. */
export const regimentsEntryHtml = (state: Pick<RegimentsScreenState, "me" | "tiles" | "launchFlagOrders">, className: string): string => {
  const all = regimentsOverview(state);
  if (!all || (all.capacity === 0 && all.total === 0)) return "";
  return `<button type="button" class="${className}" data-hud-v2-open="regiments"><span class="hud-v2-tracker-title">Regiments<span class="hud-v2-tracker-amt">${all.total} of ${all.capacity} ›</span></span><span class="hud-v2-tracker-sub">${all.total === 0 ? noRegimentsLeftText() ?? NO_REGIMENTS_YET : regimentsSummaryText(all)}</span></button>`;
};

/** A row that shows its tile on the map. */
const placeRow = (x: number, y: number, nameHtml: string, amount: string): string =>
  `<button type="button" class="v2r-place" data-v2-regiments-show="${x},${y}"><span class="v2r-name">${nameHtml}</span><span class="v2r-amt">${amount}</span></button>`;

const place = (x: number, y: number, label: string, amount: string): string => placeRow(x, y, `${esc(label)} <small>(${x}, ${y})</small>`, amount);

const isReady = (regiment: RegimentState): boolean => regiment.status === "STATIONED" && regiment.size >= 1 && regiment.forFlagX === undefined;

const sendRows = (home: Home, flags: readonly OwnFlag[]): string => {
  const ready = home.here.filter(isReady);
  if (ready.length === 0) return "";
  const near = flags
    .map((flag) => ({ flag, ms: regimentMarchMs(home.x, home.y, flag.x, flag.y) }))
    .sort((a, b) => a.ms - b.ms)
    .slice(0, FLAGS_OFFERED);
  // The strongest goes first.
  const best = [...ready].sort((a, b) => b.size - a.size);
  return near
    .map(({ flag, ms }) => {
      const to = `data-target-key="${flag.x},${flag.y}"`;
      const all = ready.length > 1 ? `<button type="button" class="v2r-btn" data-v2-regiments-send="${esc(best.map((r) => r.id).join(","))}" ${to}>Send all ${ready.length}</button>` : "";
      return `<div class="v2r-send"><span class="v2r-to">⚑ (${flag.x}, ${flag.y}) <small>${regimentTimeLeft(ms)}</small></span><button type="button" class="v2r-btn v2r-btn-gold" data-v2-regiments-send="${esc(best[0]!.id)}" ${to}>Send 1</button>${all}</div>`;
    })
    .join("");
};

const homeHtml = (home: Home, all: Overview, manpower: number): string => {
  const waiting = home.here.filter((r) => r.status === "STATIONED");
  const refilling = waiting.filter((r) => r.size < REGIMENT_SIZE).length;
  const away = home.held - home.here.length;
  const words = [
    waiting.length - refilling > 0 ? `${waiting.length - refilling} ready` : "",
    refilling > 0 ? `${refilling} refilling` : "",
    home.here.filter((r) => r.status === "TRAINING").length > 0 ? `${home.here.filter((r) => r.status === "TRAINING").length} training` : "",
    home.here.filter((r) => r.status === "MARCHING").length + away > 0 ? `${home.here.filter((r) => r.status === "MARCHING").length + away} away` : ""
  ].filter(Boolean).join(" · ");
  const room = home.active && home.held < home.capacity && all.total < REGIMENT_PLAYER_MAX;
  const train = room
    ? `<button type="button" class="v2r-btn" data-v2-regiments-train="${home.x},${home.y}"${manpower < REGIMENT_SIZE ? " disabled" : ""}>Train · ${REGIMENT_SIZE} MP</button>`
    : "";
  return `<li class="v2r-item">${place(home.x, home.y, home.label, `${home.held} of ${home.capacity}`)}${regimentRecordsHtml(waiting)}<div class="v2r-send"><span class="v2r-to">${words || (home.active ? "Empty" : "Inactive")}</span>${train}</div>${sendRows(home, all.flags)}</li>`;
};

/** Whether the regiments on a flag can heal where they stand. */
const supplyNote = (flag: OwnFlag, reach: ReadonlySet<string> | undefined): string => {
  if (!reach || flag.regiments.length === 0) return "";
  const inside = reach.has(`${flag.x},${flag.y}`);
  return `<span class="v2r-to${inside ? "" : " v2r-warn"}">${inside ? "In supply: heals here" : "Out of supply: hurt regiments don't heal here"}</span>`;
};

const flagHtml = (flag: OwnFlag, reach: ReadonlySet<string> | undefined): string => {
  const note = regimentsOnTheWayNote(flag);
  return `<li class="v2r-item">${place(flag.x, flag.y, `⚑ ${flag.order}`, regimentCountText(flag.regiments))}${regimentRecordsHtml(flag.regiments)}${supplyNote(flag, reach)}${note ? `<span class="v2r-to">${esc(note)}</span>` : ""}</li>`;
};

const movingHtml = (all: Overview, homes: ReadonlyMap<string, string>, serverNow: number): string => {
  const store = clientRegiments()?.regiments ?? [];
  const from = (r: RegimentState): string => homes.get(`${r.homeX},${r.homeY}`) ?? `(${r.homeX}, ${r.homeY})`;
  const row = (x: number, y: number, text: string, left: string): string => `<li class="v2r-item">${placeRow(x, y, esc(text), left)}</li>`;
  return [
    ...all.marching.map((r) => row(r.targetX ?? r.homeX, r.targetY ?? r.homeY, `${from(r)} → ${r.returning ? "home" : `⚑ (${r.targetX}, ${r.targetY})`}`, regimentTimeLeft((r.arrivesAt ?? serverNow) - serverNow))),
    ...all.training.map((r) => row(r.homeX, r.homeY, `${regimentIsQueued(r, regimentsAtTown(store, r.homeX, r.homeY)) ? "Queued" : "Training"} at ${from(r)}`, regimentTimeLeft((r.readyAt ?? serverNow) - serverNow)))
  ].join("");
};

/**
 * What the army can be sent at from where it stands: an idle flag's regiments first, else the home with the most ready.
 * Three of six players had an army and no idea where it could fight, or never used it (six-player playtest 2027-01-01).
 * Only what the player's own map shows, as the march banner lists it.
 */
const targetsFrom = (all: Overview): { idle: OwnFlag | undefined; home: Home | undefined } => {
  const idle = all.flags.filter((flag) => flag.idle && flag.regiments.length > 0).sort((a, b) => b.regiments.length - a.regiments.length)[0];
  const home = [...all.homes].map((entry) => ({ entry, ready: entry.here.filter(isReady).length })).filter(({ ready }) => ready > 0).sort((a, b) => b.ready - a.ready)[0]?.entry;
  return { idle, home };
};

const targetsHtml = (state: RegimentsScreenState, all: Overview, nowMs: number): string => {
  const { idle, home } = targetsFrom(all);
  const from = idle ?? home;
  // Listed targets are often only camps: the rival an army is for lies farther on, or unexplored. Shown before the first
  // regiment too: "where is my victim?" took seven minutes to answer (six-player playtest 2027-01-07, pt-predator).
  const rival = nearestRivalText(state, "town");
  const border = nearestRivalFrom();
  const showFrom = rival && border ? placeRow(border.x, border.y, "Your border nearest it", "") : "";
  const rivalRow = rival ? `<li class="v2r-item"><span class="v2r-to">Nearest rival: ${esc(rival)}</span>${showFrom}</li>` : "";
  if (!from || !state.playerNames) return rivalRow;
  const targets = marchTargetsCached({ ...state, playerNames: state.playerNames }, from, nowMs);
  const rows = targets.map((t) => {
    const odds = targetOddsText(state, from, t, nowMs);
    const reward = targetRewardText(state, t);
    const far = `${t.tiles} tiles from ${idle ? "your flag" : esc(home?.label ?? "home")}`;
    const march = idle ? `<button type="button" class="v2r-btn v2r-btn-gold" data-v2-regiments-march="${idle.x},${idle.y}" data-target-key="${t.x},${t.y}">March</button>` : "";
    return `<li class="v2r-item">${place(t.x, t.y, t.label, t.arrival.replace(`, ${UNEXPLORED_ON_THE_WAY}`, ""))}<div class="v2r-send"><span class="v2r-to">${odds ? `Win ${odds} · ` : ""}${reward ? `${reward} · ` : ""}${far}${t.arrival.includes(UNEXPLORED_ON_THE_WAY) ? ` · ${UNEXPLORED_ON_THE_WAY}` : ""}</span>${march}</div></li>`;
  }).join("");
  // "In range: House Umberly" over "Nearest rival: Mateo", 13 and 12 tiles off: "so who is nearest?" (six-player playtest
  // 2027-01-07, pt-oldphone).
  const otherHouseListed = targets.some((t) => {
    const ownerId = state.tiles.get(`${t.x},${t.y}`)?.ownerId;
    return ownerId !== undefined && !isRegimentCampTarget({ ownerId }) && ownerId !== clientRegiments()?.nearestRival?.playerId;
  });
  if (rows) return rows + (otherHouseListed ? rivalRow.replace("Nearest rival:", "Also near:") : rivalRow);
  // An army with nothing in reach was a dead end: where the nearest enemy is that you know of, or how to find one
  // (six-player playtest 2027-01-01, pt-predator with eight regiments, pt-oldphone).
  const blocked = unreachableTargetText({ ...state, playerNames: state.playerNames }, from, nowMs);
  if (blocked) return `<li class="v2r-item"><span class="v2r-to">${esc(blocked)}</span></li>${rivalRow}`;
  const farther = nearestFartherTarget({ ...state, playerNames: state.playerNames }, from, nowMs);
  // "No enemy you have seen within 30 tiles" over "Nearest rival: 18 tiles southeast" read as two answers (playtest
  // 2027-01-06, pt-warlord).
  if (rival && !farther) return `<li class="v2r-item"><span class="v2r-to">Nearest rival: ${esc(rival)}. ${nearestRivalTooFar() ? `Too far to march: take land that way first.` : "Not in sight yet: scout that way."}</span>${showFrom}</li>`;
  return `<li class="v2r-item"><span class="v2r-to">No enemy you have seen within ${MUSTER_MARCH_MAX_DISTANCE_TILES} tiles${farther ? ". Nearest:" : ". Scout drones find them."}</span>${farther ? place(farther.x, farther.y, farther.label, `${farther.tiles} tiles`) : ""}</li>${rivalRow}`;
};

/** The odds on the "In range" rows come from the server; its answer redraws the page. */
const askTargetOdds = ({ state, sendGameMessage }: Pick<HudV2Deps, "state" | "sendGameMessage">, nowMs: number): void => {
  const all = regimentsOverview(state);
  const { idle, home } = all ? targetsFrom(all) : { idle: undefined, home: undefined };
  const from = idle ?? home;
  if (from && state.playerNames) requestTargetOdds(from, marchTargetsCached(state, from, nowMs), sendGameMessage, nowMs);
};

const section = (title: string, rows: string): string => (rows ? `<h3 class="v2r-h">${title}</h3><ul class="v2r-list">${rows}</ul>` : "");

/** The screen's parts, each rewritten only when it changed, so a countdown never replaces a button under a finger. */
export const regimentsScreenParts = (state: RegimentsScreenState, nowMs = Date.now()): { head: string; flags: string; targets: string; moving: string; homes: string } => {
  const all = regimentsOverview(state);
  if (!all) return { head: "", flags: "", targets: "", moving: "", homes: `<p class="v2r-empty">No regiments here</p>` };
  const names = new Map(all.homes.map((home) => [`${home.x},${home.y}`, home.label] as const));
  const lead = all.capacity === 0
    ? `<p class="v2r-empty">Grow a Settlement to a Town to raise regiments.</p>`
    : all.total === 0
      ? `<p class="v2r-empty">Regiments take camps, towns and forts. Train your first: ${REGIMENT_SIZE} manpower and one minute, then 1 coin a day.</p>`
      : all.flags.length === 0 && all.ready > 0
        ? `<p class="v2r-empty">To send them, tap your land near the enemy, then Raise flag.</p>`
        : "";
  return {
    head: `<strong>${all.total}</strong> of ${all.capacity} · ${regimentsSummaryText(all)}`,
    flags: section("On flags", all.flags.map((flag) => flagHtml(flag, state.serverReach)).join("")),
    targets: section("In range", targetsHtml(state, all, nowMs)),
    moving: section("On the move", movingHtml(all, names, nowMs + (clientRegiments()?.clockOffsetMs ?? 0))),
    homes: `${lead}${section("At home", all.homes.map((home) => homeHtml(home, all, state.manpower)).join(""))}${all.total > 0 ? `<p class="v2r-empty">${REGIMENT_RANKS_NOTE}</p>` : ""}`
  };
};

// "On the move" comes last: a regiment put in training adds a row there, and above the homes that moved the next
// Train button away from the finger (playtest 2026-12-30, pt-predator trained one at the wrong home).
const BODY = `<div class="v2r" data-v2-scroll="regiments"><div id="v2r-flags"></div><div id="v2r-next"></div><div id="v2r-homes"></div><div id="v2r-targets"></div><div id="v2r-moving"></div></div>`;

export const renderRegimentsScreen = (deps: Pick<HudV2Deps, "state" | "sendGameMessage">, nowMs = Date.now()): void => {
  askTargetOdds(deps, nowMs);
  const parts = regimentsScreenParts(deps.state);
  writeHtml("v2s-body", BODY);
  writeHtml("v2s-head-right", `<span class="v2r-head">${parts.head}</span>`);
  writeHtml("v2r-flags", parts.flags);
  // An idle army's targets come right under it: the tracker's "Pick the next target" opened a page that began with the
  // homes, and read as the wrong one (six-player playtest 2027-01-01, pt-predator).
  const all = regimentsOverview(deps.state);
  const idle = Boolean(all && targetsFrom(all).idle);
  writeHtml("v2r-next", idle ? parts.targets : "");
  writeHtml("v2r-targets", idle ? "" : parts.targets);
  writeHtml("v2r-moving", parts.moving);
  writeHtml("v2r-homes", parts.homes);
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
