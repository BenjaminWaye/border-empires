// Runtime for the Towns screen: renders the table from your towns and handles
// its sort headers and rows. Split out of client-hud-v2-screens.ts (the router).

import { deriveTownListRows, sortTownListRows, toggleTownListSort, townListSort, type TownListRow, type TownListSort, type TownListSortKey } from "../client-town-list/client-town-list.js";
import { garrisonPlannedTileKeys } from "../client-town-growth/client-town-growth.js";
import { openUnreadTownCapture } from "../client-town-capture/client-town-capture-pending.js";
import { screen, writeHtml, type HudV2Deps } from "./client-hud-v2-context.js";
import { forgetMyTowns, myTowns, openTownAt } from "./client-hud-v2-town-runtime.js";
import { townsBannerHtml, townsBodyHtml } from "./client-hud-v2-towns.js";
import { askTownTierUpgrade } from "../client-town-ring-garrison/client-town-plot-garrison.js";
import { showTownTierUpgradeBlocked } from "../client-town-tier-upgrade-confirm/client-town-tier-upgrade-confirm.js";
import { affordableUpgradeCount, markUpgradeSent, settleSentUpgrades, townsUpgradeFor, UPGRADE_SENT_MS, type TownsUpgrade } from "./client-hud-v2-towns-upgrade.js";
import "./client-hud-v2-towns-upgrade.css";
import { pickTownFocus, pickTownFocusForAll, selectTownFocus, selectedTownFocus } from "./client-hud-v2-town-focus-pick.js";
import { townFocusLockedInMs, townTileAtFocus } from "../client-town-focus/client-town-focus-projection.js";
import type { TownsFocusState, TownsFocusView } from "./client-hud-v2-towns-focus.js";
import { TownFocusSchema, nextManpowerRefillAtMs, type TownFocus } from "@border-empires/shared";
import { shownTownFocus } from "../client-town-focus/client-town-focus.js";
import { isTownGrowthPaused } from "../client-town-growth/client-town-growth.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { empireBiota } from "../client-town-biota/client-empire-biota.js";
import { emptyTownsStep } from "../client-town-list/client-town-empty-step.js";
import { emptyTownsClick } from "./client-hud-v2-towns-empty-click.js";

/** How long "Set every town" waits for its confirming second press: long enough to read what it locks (4s was not, run 6 pt-oldphone). */
const CONFIRM_ALL_MS = 10_000;
/**
 * The armed "Set every town" focus. The button reads "Again: …" exactly while this is set, and a timer clears both
 * together, so the label never promises a confirm that has already lapsed (renders are held while hovering).
 */
let armedAll: { focus: TownFocus } | undefined;

/** Each listed town's focus. An ungarrisoned town gets none: the server applies focus to garrisoned towns only. */
const focusView = (state: Pick<ClientState, "tiles" | "me">, rows: readonly TownListRow[], nowMs = Date.now()): TownsFocusView => {
  const byKey = new Map<string, TownsFocusState>();
  for (const row of rows) {
    const key = `${row.x},${row.y}`;
    const town = state.tiles.get(key)?.town;
    if (!town || !row.garrisoned) continue;
    const selected = selectedTownFocus(key);
    byKey.set(key, { active: shownTownFocus(town), growthPaused: isTownGrowthPaused(town, { explainUnfed: true, nowMs }), ...(town.growthEndedByWorldbreaker ? { growthEnded: true } : {}), lockedInMs: townFocusLockedInMs(town, nowMs), ...(selected ? { selected } : {}) });
  }
  // A change locks until the next refill, the same moment for every town (optimisticTownFocus).
  const lockForMs = state.me ? Math.max(0, nextManpowerRefillAtMs(state.me, nowMs) - nowMs) : undefined;
  return { byKey, ...(armedAll ? { confirmAll: armedAll.focus } : {}), ...(lockForMs !== undefined ? { lockForMs } : {}) };
};

const SORT_KEYS: ReadonlySet<string> = new Set<TownListSortKey>(["gold", "manpower", "population", "growth", "slots"]);

/** What the table was last built from: rebuilt only when the town list, sort or screen changes, not every HUD tick. */
let built: { towns: unknown; sort: TownListSort; body: HTMLElement | null; order: readonly string[]; rows: readonly TownListRow[]; upgrades: ReadonlyMap<string, TownsUpgrade> } | undefined;

/** `keepOrder`: redraw in the current row order, so a focus pick that changes a sorted figure can't move rows under the pointer. */
export const renderTownsScreen = (deps: HudV2Deps, options: { force?: boolean; keepOrder?: boolean } = {}): void => {
  const towns = myTowns(deps);
  const sort = townListSort();
  const body = document.getElementById("v2s-body");
  // The header's biota figures change without the town list changing (a site developed, a trade), so the header is
  // rewritten even when the table is kept; its town count stays the table's row count.
  const biota = empireBiota(deps.state.manpowerBreakdown.biotaTowns, deps.state.resourceSlots.bonusSupply?.supply.LUXURY_BIOTA ?? 0);
  // A sent upgrade that landed (or timed out) redraws even under the pointer, in place.
  const settled = settleSentUpgrades(deps.state, Date.now());
  const keepTable = !options.force && !settled && built !== undefined && built.body === body &&
    ((built.towns === towns && built.sort === sort) || document.querySelector(".v2l-table:hover") !== null);
  if (keepTable && built) {
    writeHtml("v2s-head-right", townsBannerHtml(built.rows, biota, affordableUpgradeCount(built.upgrades.values(), deps.state)));
    return;
  }
  const previousOrder = (options.keepOrder || settled) && built?.body === body ? built.order : undefined;
  // The town list is cached for a moment: read each town from live tiles, at its shown focus (or the one previewed
  // on its row), so Coin, MP and growth move the moment a focus is picked or confirmed.
  const shown = towns.map((tile) => townTileAtFocus(deps.state.tiles.get(`${tile.x},${tile.y}`) ?? tile));
  const live = shown.map((tile) => {
    const previewing = selectedTownFocus(`${tile.x},${tile.y}`);
    return previewing ? townTileAtFocus(tile, previewing) : tile;
  });
  const derive = (tiles: Tile[]): TownListRow[] =>
    deriveTownListRows(tiles, deps.state.me, deps.state.tiles, garrisonPlannedTileKeys(deps.state), deps.state.manpowerBreakdown.biotaTowns);
  // Sort on the towns as they stand, and show the preview in place: a previewed row must not jump away from its ✓.
  const rowByKey = new Map(derive(live).map((row) => [`${row.x},${row.y}`, row]));
  const sorted = sortTownListRows(derive(shown), sort).map((row) => rowByKey.get(`${row.x},${row.y}`) ?? row);
  const rank = new Map(previousOrder?.map((key, index) => [key, index]));
  const rows = previousOrder ? [...sorted].sort((a, b) => (rank.get(`${a.x},${a.y}`) ?? Infinity) - (rank.get(`${b.x},${b.y}`) ?? Infinity)) : sorted;
  const upgrades = new Map<string, TownsUpgrade>();
  for (const { x, y } of rows) {
    const upgrade = townsUpgradeFor(deps.state, deps.state.tiles.get(`${x},${y}`));
    if (upgrade) upgrades.set(`${x},${y}`, upgrade);
  }
  built = { towns, sort, body, order: rows.map((row) => `${row.x},${row.y}`), rows, upgrades };
  writeHtml("v2s-head-right", townsBannerHtml(rows, biota, affordableUpgradeCount(upgrades.values(), deps.state)));
  writeHtml("v2s-body", townsBodyHtml(rows, sort, focusView(deps.state, rows), rows.length === 0 ? emptyTownsStep(deps.state) : undefined, upgrades));
  // A row reading "…" is waiting on a coin figure only a tile-detail reply carries; without this it stayed
  // at 0.0 until you opened that town (playtest 2026-11-16). The request throttles and dedupes itself.
  for (const row of rows) {
    if (!row.coinPending) continue;
    const tile = deps.state.tiles.get(`${row.x},${row.y}`);
    if (tile) deps.actionFlow.requestTileDetailIfNeeded(tile);
  }
};

/** Sends a confirmed upgrade and marks its row "Upgrading…" at once; the list otherwise showed nothing until the server answered. */
const sendUpgrade = (deps: HudV2Deps, message: { type: "UPGRADE_TOWN_TIER"; x: number; y: number }): void => {
  const tile = deps.state.tiles.get(`${message.x},${message.y}`);
  if (!deps.sendGameMessage(message) || !tile) return;
  markUpgradeSent(tile, Date.now());
  const redraw = (): void => { if (screen.id === "towns") renderTownsScreen(deps, { force: true, keepOrder: true }); };
  redraw();
  setTimeout(redraw, UPGRADE_SENT_MS + 50);
};

/** Clicks on the Towns screen; true when handled. `closeList` closes the screen to the map. */
export const townsClick = (deps: HudV2Deps, target: Element, closeList: () => void): boolean => {
  // Focus icons sit beside each row, not inside its open-the-town button.
  const one = target.closest<HTMLElement>("[data-v2-towns-focus]");
  const oneFocus = TownFocusSchema.safeParse(one?.dataset.focus);
  if (one && oneFocus.success) {
    // A tap previews the focus on that row; its ✓ confirms.
    if (!(one as HTMLButtonElement).disabled) selectTownFocus(deps, one.dataset.v2TownsFocus ?? "", oneFocus.data);
    renderTownsScreen(deps, { force: true, keepOrder: true });
    return true;
  }
  const confirm = target.closest<HTMLElement>("[data-v2-towns-focus-confirm]");
  if (confirm) {
    const key = confirm.dataset.v2TownsFocusConfirm ?? "";
    const focus = selectedTownFocus(key);
    if (focus) pickTownFocus(deps, key, focus);
    renderTownsScreen(deps, { force: true, keepOrder: true });
    return true;
  }
  const all = target.closest<HTMLButtonElement>("[data-v2-towns-focus-all]");
  const allFocus = TownFocusSchema.safeParse(all?.dataset.v2TownsFocusAll);
  if (all && allFocus.success) {
    if (!all.disabled) {
      // First press arms it; a second press while the button reads "Again" switches every town.
      if (armedAll?.focus === allFocus.data) {
        armedAll = undefined;
        pickTownFocusForAll(deps, myTowns(deps), allFocus.data);
      } else {
        const armed = { focus: allFocus.data };
        armedAll = armed;
        setTimeout(() => {
          if (armedAll !== armed) return;
          armedAll = undefined;
          if (screen.id === "towns") renderTownsScreen(deps, { force: true, keepOrder: true });
        }, CONFIRM_ALL_MS);
      }
    }
    renderTownsScreen(deps, { force: true, keepOrder: true });
    return true;
  }
  if (emptyTownsClick(deps, target, closeList)) return true;
  const sortButton = target.closest<HTMLElement>("[data-v2-towns-sort]");
  if (sortButton) {
    const key = sortButton.dataset.v2TownsSort;
    if (key && SORT_KEYS.has(key)) {
      toggleTownListSort(key as TownListSortKey);
      renderTownsScreen(deps, { force: true });
    }
    return true;
  }
  const upgradeButton = target.closest<HTMLElement>("[data-v2-towns-upgrade]");
  if (upgradeButton) {
    const key = upgradeButton.dataset.v2TownsUpgrade ?? "";
    const tile = deps.state.tiles.get(key);
    // Read again at the press: coin or a FOOD slot may have come or gone since the list was built.
    const upgrade = townsUpgradeFor(deps.state, tile);
    if (tile && upgrade?.blocked) showTownTierUpgradeBlocked(deps.state, tile, upgrade.blocked);
    else if (tile && upgrade && !upgrade.sent) askTownTierUpgrade(tile, { state: deps.state, sendGameMessage: (message) => sendUpgrade(deps, message), now: Date.now });
    renderTownsScreen(deps, { force: true, keepOrder: true });
    return true;
  }
  const row = target.closest<HTMLElement>("[data-v2-towns-open]");
  if (!row) return false;
  const [x, y] = (row.dataset.v2TownsOpen ?? "").split(",").map(Number);
  const tile = x !== undefined && y !== undefined ? deps.state.tiles.get(`${x},${y}`) : undefined;
  if (!tile?.town || tile.ownerId !== deps.state.me) {
    // Lost or gone since the list was built: keep the list open and drop the stale row.
    forgetMyTowns();
    renderTownsScreen(deps, { force: true });
    return true;
  }
  closeList();
  // An unread capture opens its capture card (once the list has closed); the card has its own Jump to Town.
  if (openUnreadTownCapture(`${tile.x},${tile.y}`)) return true;
  openTownAt(deps, tile.x, tile.y);
  return true;
};
