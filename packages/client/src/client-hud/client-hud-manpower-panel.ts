import type { ClientState } from "../client-state/client-state.js";
import type { renderManpowerPanelHtml } from "../client-side-panel-html/client-side-panel-html.js";
import { buildManpowerPanelMusterFlags, wireManpowerPanel } from "../client-muster-flags-panel/client-muster-flags-panel.js";
import { withMarchArrival } from "../client-march-arrival/client-march-arrival.js";
import { regimentsEntryHtml } from "../client-hud-v2/client-hud-v2-regiments.js";
import { patchHtmlInPlace } from "../client-dom-patch/client-dom-patch.js";
import { freshNextBatchAmount, nextManpowerRefillForPlayer } from "../client-manpower-gauge/client-manpower-refill.js";

export type HudManpowerPanelDeps = {
  state: ClientState;
  dom: { hud: HTMLElement; panelManpowerEl: HTMLElement };
  renderManpowerPanelHtml: typeof renderManpowerPanelHtml;
  formatManpowerAmount: (value: number) => string;
  rateToneClass: (rate: number) => string;
  wrapX: (x: number) => number;
  wrapY: (y: number) => number;
  requestViewRefresh: () => void;
  sendGameMessage: (payload: unknown, message?: string) => boolean;
  rerender: () => void;
  /** The HUD's error-isolating wrapper, so a throwing panel falls back instead of blanking the HUD. */
  safeHtml: (label: string, fallback: string, render: () => string) => string;
  fallbackHtml: string;
};

/** Renders and wires the manpower detail panel extracted from client-hud.ts. */
export const renderHudManpowerPanel = (deps: HudManpowerPanelDeps): void => {
  const { state, dom } = deps;
  const nowMs = Date.now();
  const html = deps.safeHtml("renderManpowerPanelHtml", deps.fallbackHtml, () =>
    deps.renderManpowerPanelHtml({
      manpower: state.manpower,
      manpowerCap: state.manpowerCap,
      manpowerRegenPerMinute: state.manpowerRegenPerMinute,
      nextBatchAmount: freshNextBatchAmount(state.me, state.nextManpowerBatchAmount, state.nextManpowerBatchAmountAt, nowMs),
      manpowerBreakdown: state.manpowerBreakdown,
      musterFlags: withMarchArrival(state, buildManpowerPanelMusterFlags(state.tiles.values(), state.me, state.manpowerCap, state.manpower, state.musterAmountRateByTile, (x, y) => state.tiles.get(`${x},${y}`))),
      regimentsRow: regimentsEntryHtml(state, "manpower-regiments-btn"),
      formatManpowerAmount: deps.formatManpowerAmount,
      rateToneClass: deps.rateToneClass,
      nextRefillAtMs: nextManpowerRefillForPlayer(state.me, nowMs)
    })
  );
  // Patched, not replaced: the panel redraws every second, and a fresh row under the finger swallowed the tap.
  patchHtmlInPlace(dom.panelManpowerEl, html);
  wireManpowerPanel(dom.hud, state, { wrapX: deps.wrapX, wrapY: deps.wrapY, requestViewRefresh: deps.requestViewRefresh, rerender: deps.rerender });
};
