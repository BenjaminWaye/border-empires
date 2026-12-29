// One small text button in a minor row (the tile bar's and the town screen's). A disabled one says why on the
// button itself: the reason used to sit only in its title, a tooltip a phone never shows, so a blocked Relay
// Beacon read as greyed out for no reason (Playtest Run 5). One short of FOOD slots gets a link beside it,
// "Farm Plot in Ashford ›", to the nearest town that can take one (client-hud-v2-farm-plot-pointer.ts), and one short of
// another slot gets one to the building that supplies it (client-hud-v2-slot-supplier-pointer.ts). The
// link is its own button: the greyed build keeps its label and stays inert, so a tap on "Build Relay Beacon"
// never moves the map to another town.
import type { TileActionDef } from "../client-types.js";
import { firstSightLabelAttr } from "../client-hud-explain/client-hud-explain-terms.js";
import { FARM_PLOT_POINTER_ACTION, farmPlotPointerAttrs, farmPlotPointerFor, farmPlotPointerTitle } from "./client-hud-v2-farm-plot-pointer.js";
import { slotSupplierPointerAttrs, slotSupplierPointerFor } from "./client-hud-v2-slot-supplier-pointer.js";

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const minorActionButtonHtml = (a: TileActionDef, targetAttrs: string, enabledTitle: string, label = a.label): string => {
  const why = a.disabled ? a.disabledReason ?? "" : "";
  const title = a.disabled ? [a.warning, why || label].filter(Boolean).join(" · ") : enabledTitle || label;
  // A warning (an upgrade that will leave the town Unruly) shows on the button too, enabled or not.
  const warnHtml = a.warning ? `<span class="hud-v2-minor-why hud-v2-minor-warn">⚠ ${esc(a.warning)}</span>` : "";
  const whyHtml = `${why ? `<span class="hud-v2-minor-why">${esc(why)}</span>` : ""}${warnHtml}`;
  const button = `<button type="button" class="hud-v2-minor${a.disabled ? " hud-v2-minor-off" : ""}" data-hud-v2-action="${esc(a.id)}"${targetAttrs}${a.disabled ? " disabled" : ""} title="${esc(title)}"${firstSightLabelAttr(label)}>${esc(label)}${whyHtml}</button>`;
  const farm = a.disabled && a.id !== FARM_PLOT_POINTER_ACTION ? farmPlotPointerFor(why) : undefined;
  const supplier = a.disabled && !farm ? slotSupplierPointerFor(why) : undefined;
  if (supplier) return `${button}<button type="button" class="hud-v2-minor hud-v2-minor-link hud-v2-minor-farm"${slotSupplierPointerAttrs(supplier)} title="${esc(`Build ${supplier.label}`)}">${esc(supplier.label)} ›</button>`;
  if (!farm) return button;
  const where = farm.name ? `Farm Plot in ${farm.name}` : "Farm Plot";
  return `${button}<button type="button" class="hud-v2-minor hud-v2-minor-link hud-v2-minor-farm"${farmPlotPointerAttrs(farm)} title="${esc(farmPlotPointerTitle(farm))}">${esc(where)} ›</button>`;
};
