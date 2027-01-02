// What the Regiments screen, the tracker's row and the Chronicle say about your regiments: how many, where, doing what.
import { REGIMENT_PLAYER_MAX, REGIMENT_SIZE, homedRegimentCount, regimentHomeAt, regimentsAtTown, type FlagRegiment, type RegimentState } from "@border-empires/shared";
import { noRegimentsLeftText } from "../client-battle-banner/client-army-notice.js";
import type { MarchTargetsState } from "../client-march-targets/client-march-targets.js";
import { flagOrderName } from "../client-muster-orders/client-muster-order-name.js";
import { nearestRivalText } from "../client-regiments/client-regiments-rival.js";
import { ownFlagRegiments } from "../client-regiments/client-regiments-on-flag.js";
import { clientRegiments } from "../client-regiments/client-regiments-state.js";
import { musterFightIsClaim } from "../client-side-panel-html/client-side-panel-html.js";
import type { ClientState } from "../client-state/client-state.js";

export type RegimentsScreenState = Pick<ClientState, "me" | "tiles" | "manpower"> & Partial<Pick<ClientState, "serverReach" | "attackPreviewCacheByKey" | "domainIds" | "launchFlagOrders" | "musterFlagLimit" | "activeTruces"> & MarchTargetsState>;

/**
 * What the row says until there is one. Two of six players never raised any: "nothing on screen gave me a reason to"
 * (playtest 2026-12-29).
 */
const NO_REGIMENTS_YET = "None yet · 100 Ancillaries each, guard towns and take camps";
export const esc = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type Home = { x: number; y: number; kind: "town" | "afc" | "fort"; label: string; capacity: number; active: boolean; held: number; here: RegimentState[] };
export type OwnFlag = { x: number; y: number; order: string; idle: boolean; fighting: boolean; regiments: readonly FlagRegiment[] };
export type Overview = { homes: Home[]; flags: OwnFlag[]; onFlags: number; ready: number; refilling: number; training: RegimentState[]; marching: RegimentState[]; total: number; capacity: number };

/** Everything the screen and the tracker's row say; undefined while regiments are off. */
export const regimentsOverview = (state: Pick<RegimentsScreenState, "me" | "tiles" | "launchFlagOrders">): Overview | undefined => {
  const store = clientRegiments();
  if (!store) return undefined;
  const onFlags = ownFlagRegiments(state);
  const homes: Home[] = [];
  const flags: OwnFlag[] = [];
  for (const tile of state.tiles.values()) {
    if (tile.muster?.ownerId === state.me) flags.push({ x: tile.x, y: tile.y, order: flagOrderName(state, tile), idle: tile.muster.mode === "HOLD" && tile.muster.focus !== "BORDER", fighting: tile.muster.inFlight === true && !musterFightIsClaim(tile.muster, state.me, (x, y) => state.tiles.get(`${x},${y}`)), regiments: tile.muster.regiments ?? [] });
    const home = regimentHomeAt(tile, state.me);
    if (!home || home.capacity <= 0) continue;
    const label = home.kind === "town" ? tile.town?.name ?? "Town" : home.kind === "afc" ? "AFC" : "Fort";
    homes.push({ x: tile.x, y: tile.y, kind: home.kind, label, capacity: home.capacity, active: home.active, held: homedRegimentCount(store.regiments, onFlags, tile.x, tile.y), here: regimentsAtTown(store.regiments, tile.x, tile.y) });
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

/**
 * With the whole army at home and nobody training, who it could march on: a player trained one, and nothing said what for
 * (six-player playtest round 18, pt-grandparent).
 */
const nobodyOut = (state: Pick<RegimentsScreenState, "playerNames" | "allies">, all: Overview): string => {
  if (all.ready === 0 || all.onFlags + all.marching.length + all.training.length > 0) return "";
  const rival = nearestRivalText(state);
  return rival ? ` · ${rival.replace(" of your border", "")}` : "";
};

/**
 * How many regiments stand ready with none out or training and a rival to march on, for the phone's folded tracker; 0
 * otherwise. Three were ready on opening the game, and nothing on screen said so (round 19, pt-warlord).
 */
export const idleArmyCount = (flags: ReadonlyArray<{ regiments?: readonly unknown[] | undefined }>): number => {
  const store = clientRegiments();
  if (!store?.nearestRival || flags.some((flag) => flag.regiments?.length) || store.regiments.some((r) => r.status !== "STATIONED")) return 0;
  return store.regiments.filter((r) => r.size >= REGIMENT_SIZE && r.forFlagX === undefined).length;
};

/** Every regiment of yours, those on your flags included; 0 while regiments are off. */
export const armySize = (flags: ReadonlyArray<{ regiments?: readonly unknown[] | undefined }>): number => {
  const store = clientRegiments();
  return store ? store.regiments.length + flags.reduce((sum, flag) => sum + (flag.regiments?.length ?? 0), 0) : 0;
};

/** The tracker's row and the Manpower panel's button that open the screen; "" while regiments are off or nowhere to train one. */
export const regimentsEntryHtml = (state: Pick<RegimentsScreenState, "me" | "tiles" | "launchFlagOrders" | "playerNames" | "allies">, className: string): string => {
  const all = regimentsOverview(state);
  if (!all || (all.capacity === 0 && all.total === 0)) return "";
  return `<button type="button" class="${className}" data-hud-v2-open="regiments"><span class="hud-v2-tracker-title">Regiments<span class="hud-v2-tracker-amt">${all.total} of ${all.capacity} ›</span></span><span class="hud-v2-tracker-sub">${all.total === 0 ? noRegimentsLeftText() ?? NO_REGIMENTS_YET : esc(regimentsSummaryText(all) + nobodyOut(state, all))}</span></button>`;
};
