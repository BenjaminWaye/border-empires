// Marks game words on tile menus, confirm prompts and cards so a newcomer gets their one-line explanation the
// first time the word is on screen (client-hud-explain-first-sight.ts). First-15 playtest rounds 1-4: the
// newcomer and grandparent personas tripped on "garrison", "manpower" (and "m.p."), "reach", "Expand To" and
// "Domain" in exactly these places. Unlike the HUD bar's words (hudExplainAttr), a marked term is passive: taps
// on it act as before.
import type { HudExplainKey } from "./client-hud-explain.js";

/** The attribute that has an element explain `key` on first sight. */
export const firstSightAttr = (key: HudExplainKey): string => ` data-first-sight="${key}"`;

/** The word an action label teaches: "Expand To", "Garrison", "Garrison now", "Garrison Many…". */
export const firstSightLabelKey = (label: string | undefined): HudExplainKey | undefined => {
  if (!label) return undefined;
  if (/^Expand To\b/.test(label)) return "expand";
  if (/^Garrison\b/.test(label)) return "garrison";
  return undefined;
};

/** The word a cost or note teaches: "11 manpower", "70 m.p.", "+85 tiles into reach". */
export const firstSightCostKey = (text: string | undefined): HudExplainKey | undefined => {
  if (!text) return undefined;
  if (/\bmanpower\b|\bm\.p\./i.test(text)) return "manpower";
  if (/\binto reach\b/i.test(text)) return "reach";
  return undefined;
};

const attrOf = (key: HudExplainKey | undefined): string => (key ? firstSightAttr(key) : "");

export const firstSightLabelAttr = (label: string | undefined): string => attrOf(firstSightLabelKey(label));
export const firstSightCostAttr = (text: string | undefined): string => attrOf(firstSightCostKey(text));

/** For DOM-built elements: marks `el` with `key`, or clears a stale mark. */
export const setFirstSight = (el: HTMLElement, key: HudExplainKey | undefined): void => {
  if (key) el.dataset.firstSight = key;
  else delete el.dataset.firstSight;
};
