// Shared plumbing for the new HUD's controller and screens: the dependency
// contract, which screen is open, and a region writer that only touches the
// DOM when the HTML changed (keeping list scroll positions across rewrites).

import { clearTownPlotPlacement } from "../client-town-plot-placement/client-town-plot-placement.js";
import type { createClientActionFlow } from "../client-action-flow.js";
import type { BuildingCategory } from "../client-tile-menu-building-category/client-tile-menu-building-category.js";
import type { ClientState } from "../client-state/client-state.js";
import { measuredCompactFocusRowOffset, type CompactFocusOptions } from "./client-hud-v2-compact-camera.js";

export type HudV2ActionFlow = Pick<
  ReturnType<typeof createClientActionFlow>,
  "chooseTech" | "cancelOngoingCapture" | "openSingleTileActionMenu" | "handleTileAction" | "hideTileActionMenu" | "tileMenuViewForTile" | "requestTileDetailIfNeeded"
> &
  /** Shows the build placement bar after the HUD arms a placement (the tracker's Relay Beacon step). */
  Partial<Pick<ReturnType<typeof createClientActionFlow>, "renderPlacementOverlay">> &
  /** The town screen's Garrison plots queues a Garrison per plot through these. */
  Partial<Pick<ReturnType<typeof createClientActionFlow>, "requestSettlement" | "processDevelopmentQueue">> &
  /** A tile's buildings without its whole menu view (the phone plot pick checks every plot of a ring). */
  Partial<Pick<ReturnType<typeof createClientActionFlow>, "menuActionsForSingleTile" | "splitTileActionsIntoTabs">> &
  /** The Towns screen's no-town Explore taps unexplored ground exactly as a map tap does. */
  Partial<Pick<ReturnType<typeof createClientActionFlow>, "handleTileSelection">>;

export type HudV2Deps = {
  state: ClientState;
  renderHud: () => void;
  requestViewRefresh: () => void;
  wrapX: (x: number) => number;
  wrapY: (y: number) => number;
  setActivePanel: (panel: ClientState["activePanel"]) => void;
  sendGameMessage: (payload: unknown, message?: string) => boolean;
  actionFlow: HudV2ActionFlow;
  /** The colour the map paints an owner's land (rivals are hue-shifted away from yours); badges must match it. */
  ownerColor: (ownerId: string) => string;
};

export type HudV2ScreenId = "manifest" | "afc" | "diplomacy" | "ranks" | "towns" | "chronicle" | "town" | "battle" | "profile" | "regiments";

/** Screens drawn in the shared full-screen frame over the darkened map. */
export const FRAME_SCREENS: ReadonlySet<HudV2ScreenId> = new Set<HudV2ScreenId>(["manifest", "afc", "diplomacy", "ranks", "towns", "profile", "regiments"]);

export type HudV2ScreenState = {
  id: HudV2ScreenId | null;
  manifestSelectedId: string;
  manifestClosedLanes: Set<string>;
  diplomacyTargetId: string | undefined;
  chronicleRival: string;
  chronicleTab: "yours" | "ahead" | "world" | "updates";
  /** Changelog watermark when Updates opened, so the list does not collapse once it is marked seen. */
  chronicleUpdatesBaseline: number | undefined;
  /** The release note opened on Updates (its updateKey); undefined opens the newest unread, null closes all. */
  chronicleOpenUpdate: string | null | undefined;
  chronicleSelectedId: string | undefined;
  /** Activity read watermark when the Chronicle opened, so its "while you were away" losses stay put once marked read. */
  chronicleAwaySince: number | undefined;
  townBuildSelection: string | undefined;
  townCategory: BuildingCategory | undefined;
};

export const screen: HudV2ScreenState = {
  id: null,
  manifestSelectedId: "",
  manifestClosedLanes: new Set<string>(),
  diplomacyTargetId: undefined,
  chronicleRival: "",
  chronicleTab: "yours",
  chronicleUpdatesBaseline: undefined,
  chronicleOpenUpdate: undefined,
  chronicleSelectedId: undefined,
  chronicleAwaySince: undefined,
  townBuildSelection: undefined,
  townCategory: undefined
};

const written = new Map<string, string>();

/**
 * Writes `html` into the element with `id` when it changed; restores scroll of
 * `[data-v2-scroll]` lists and the open state of `details[data-v2-open]`
 * explainers, so a repaint (e.g. a score tick) doesn't snap them shut.
 */
export const writeHtml = (id: string, html: string): void => {
  if (written.get(id) === html) return;
  const el = document.getElementById(id);
  if (!el) return;
  const scrolls = new Map<string, { top: number; left: number }>();
  el.querySelectorAll<HTMLElement>("[data-v2-scroll]").forEach((node) => scrolls.set(node.dataset.v2Scroll ?? "", { top: node.scrollTop, left: node.scrollLeft }));
  const open = new Set<string>();
  el.querySelectorAll<HTMLDetailsElement>("details[data-v2-open]").forEach((node) => { if (node.open) open.add(node.dataset.v2Open ?? ""); });
  el.innerHTML = html;
  el.querySelectorAll<HTMLDetailsElement>("details[data-v2-open]").forEach((node) => { if (open.has(node.dataset.v2Open ?? "")) node.open = true; });
  el.querySelectorAll<HTMLElement>("[data-v2-scroll]").forEach((node) => {
    const at = scrolls.get(node.dataset.v2Scroll ?? "");
    if (at?.top) node.scrollTop = at.top;
    if (at?.left) node.scrollLeft = at.left;
  });
  written.set(id, html);
};

/** Forget what was written under these ids (their container was replaced). */
export const forgetWritten = (...ids: string[]): void => {
  for (const id of ids) written.delete(id);
};

export const syncScreenBodyClasses = (): void => {
  const body = document.body;
  for (const cls of Array.from(body.classList)) if (cls.startsWith("hud-v2-screen-")) body.classList.remove(cls);
  if (!screen.id) return;
  body.classList.add("hud-v2-screen-open", `hud-v2-screen-${screen.id}`);
  if (FRAME_SCREENS.has(screen.id)) body.classList.add("hud-v2-screen-frame");
};

/** Long enough to drop the second tap of a double tap, short enough that a deliberate tap never meets it. */
export const SCREEN_OPENED_GRACE_MS = 800;
let screenOpenedAt = Number.NEGATIVE_INFINITY;
export const screenJustOpened = (nowMs = performance.now()): boolean => nowMs - screenOpenedAt < SCREEN_OPENED_GRACE_MS;

export const SCREEN_HOST_ID = "hud-v2-screen";

/** Opens `id` with its skeleton markup (no-op when it's already open). */
export const setScreen = (id: HudV2ScreenId, skeletonHtml: string): void => {
  if (screen.id === id) return;
  screenOpenedAt = performance.now();
  const host = document.getElementById(SCREEN_HOST_ID);
  if (!host) return;
  clearTownPlotPlacement(); // a town plot pick belongs to the town screen this replaces
  screen.id = id;
  host.innerHTML = skeletonHtml;
  written.clear();
  syncScreenBodyClasses();
};

export const clearScreen = (): void => {
  if (!screen.id) return;
  clearTownPlotPlacement();
  screen.id = null;
  const host = document.getElementById(SCREEN_HOST_ID);
  if (host) host.innerHTML = "";
  written.clear();
  syncScreenBodyClasses();
};

export const FRAME_SKELETON = `<div class="v2s-backdrop" aria-hidden="true"></div>
  <header class="v2s-head"><h1 class="v2s-title" id="v2s-title"></h1><span class="v2s-hint" id="v2s-hint"></span><button type="button" class="v2s-back" data-v2-close><span class="v2s-back-arrow" aria-hidden="true">◁</span> <span id="v2s-back-label">Map</span> <kbd>Esc</kbd></button><div class="v2s-head-right" id="v2s-head-right"></div></header>
  <div class="v2s-body" id="v2s-body"></div>`;

/** The Chronicle sheet. On a phone it hides while a tile sheet is up (client-hud-v2-compact-screens.css). */
export const CHRONICLE_DRAWER_SELECTOR = ".v2c-drawer";

/**
 * Centres the map on (x, y) and selects it; on a phone, centred in the map left visible above the bottom panels.
 * `options` tell the phone framing what is about to change on screen (client-hud-v2-compact-camera.ts).
 */
export const focusCamera = (
  deps: Pick<HudV2Deps, "state" | "wrapX" | "wrapY" | "requestViewRefresh">, x: number, y: number,
  options?: CompactFocusOptions
): void => {
  const { state } = deps;
  const selected = { x: deps.wrapX(x), y: deps.wrapY(y) };
  state.camX = selected.x;
  state.camY = deps.wrapY(y + measuredCompactFocusRowOffset(state.zoom, undefined, undefined, options));
  state.camSubX = 0;
  state.camSubY = 0;
  state.selected = selected;
  deps.requestViewRefresh();
};

/** Viewport centre, for opening a tile menu that isn't anchored to a click. */
export const screenCentre = (): { x: number; y: number } => ({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
