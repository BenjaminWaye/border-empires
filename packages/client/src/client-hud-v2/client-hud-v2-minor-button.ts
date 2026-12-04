// One small text button in a minor row (the tile bar's and the town screen's). A disabled one says why on the
// button itself: the reason used to sit only in its title, a tooltip a phone never shows, so a blocked Relay
// Beacon read as greyed out for no reason (Playtest Run 5). One short of FOOD slots becomes a link to a Farm
// Plot in the nearest town that can take one (client-hud-v2-farm-plot-pointer.ts).
import type { TileActionDef } from "../client-types.js";
import { firstSightLabelAttr } from "../client-hud-explain/client-hud-explain-terms.js";
import { farmPlotPointerAttrs, farmPlotPointerFor, farmPlotPointerTitle } from "./client-hud-v2-farm-plot-pointer.js";

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const minorActionButtonHtml = (a: TileActionDef, targetAttrs: string, enabledTitle: string, label = a.label): string => {
  const why = a.disabled ? a.disabledReason ?? "" : "";
  const farm = a.disabled ? farmPlotPointerFor(why) : undefined;
  if (farm) {
    return `<button type="button" class="hud-v2-minor hud-v2-minor-farm"${farmPlotPointerAttrs(farm)} title="${esc(farmPlotPointerTitle(farm))}"${firstSightLabelAttr(label)}>${esc(label)}<span class="hud-v2-minor-why">${esc(why)} · Farm Plot ›</span></button>`;
  }
  const title = a.disabled ? why || label : enabledTitle || label;
  const whyHtml = why ? `<span class="hud-v2-minor-why">${esc(why)}</span>` : "";
  return `<button type="button" class="hud-v2-minor${a.disabled ? " hud-v2-minor-off" : ""}" data-hud-v2-action="${esc(a.id)}"${targetAttrs}${a.disabled ? " disabled" : ""} title="${esc(title)}"${firstSightLabelAttr(label)}>${esc(label)}${whyHtml}</button>`;
};
