// Markup for the Towns screen's no-town next step (client-town-empty-step.ts). Terse HUD copy: what to do, its
// price, and what is still short. The button opens that tile's own menu (client-hud-v2-towns-runtime.ts).
import { costRange } from "../client-town-ring-garrison/client-town-ring-garrison.js";
import type { EmptyTownsExpandPrice, EmptyTownsStep } from "./client-town-empty-step.js";

const esc = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

const count = (value: number): string => Math.round(value).toLocaleString("en-US");

/** "Expand To 25 MP, then Garrison 20–100 MP · need 5 more MP": the Garrison range is the town alone up to its ring. */
export const expandStepCost = (price: EmptyTownsExpandPrice): string => {
  const parts = [`Expand To ${count(price.expandManpower)} MP, then Garrison ${costRange(price.garrisonManpower, price.ringTiles)} MP`];
  if (price.expandGold + price.garrisonGold > 0) parts.push(`${count(price.expandGold)} + ${costRange(price.garrisonGold, price.ringTiles)} coin`);
  if (price.manpowerShort > 0) parts.push(`need ${count(price.manpowerShort)} more MP`);
  if (price.goldShort > 0) parts.push(`need ${count(price.goldShort)} more coin`);
  return parts.join(" · ");
};

/** Which data attribute the screen's click handler reads: a town opens its tile menu, Explore taps the ground. */
export const EMPTY_TOWNS_OPEN_ATTR = "data-v2-towns-next";
export const EMPTY_TOWNS_EXPLORE_ATTR = "data-v2-towns-explore";

export const emptyTownsHtml = (step: EmptyTownsStep | undefined, wrapClass: string): string => {
  const button = (attr: string, x: number, y: number, title: string, sub: string): string =>
    `<button type="button" class="empty-towns-step" ${attr}="${x},${y}"><b>${title}</b><small>${sub}</small></button>`;
  if (!step) return `<div class="${wrapClass}">No towns yet</div>`;
  if (step.kind === "redeploy") return `<div class="${wrapClass}">No towns · No land left<br><small>Redeploy calls down a new AFC</small></div>`;
  if (step.kind === "explore") return `<div class="${wrapClass}">No towns · None in reach${button(EMPTY_TOWNS_EXPLORE_ATTR, step.x, step.y, "Explore", "Find a town to take")}</div>`;
  const sub = step.priced ? expandStepCost(step) : "Expand To";
  return `<div class="${wrapClass}">No towns yet${button(EMPTY_TOWNS_OPEN_ATTR, step.x, step.y, `Take ${esc(step.name)}`, esc(sub))}</div>`;
};
