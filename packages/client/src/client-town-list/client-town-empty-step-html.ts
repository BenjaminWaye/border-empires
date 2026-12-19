// Markup for the Towns screen's no-town next step (client-town-empty-step.ts). Terse HUD copy: what to do, its
// price, and what is still short. The button opens that tile's own menu, which does the action.
import type { EmptyTownsStep } from "./client-town-empty-step.js";

const esc = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

const count = (value: number): string => Math.round(value).toLocaleString("en-US");

/** "Expand To 25 MP, then Garrison 20 MP · 4 coin · need 5 more MP". */
export const expandStepCost = (step: Extract<EmptyTownsStep, { kind: "expand" }>): string => {
  const parts = [`Expand To ${count(step.expandManpower)} MP, then Garrison ${count(step.garrisonManpower)} MP`];
  const gold = step.expandGold + step.garrisonGold;
  if (gold > 0) parts.push(`${count(gold)} coin`);
  if (step.manpowerShort > 0) parts.push(`need ${count(step.manpowerShort)} more MP`);
  if (step.goldShort > 0) parts.push(`need ${count(step.goldShort)} more coin`);
  return parts.join(" · ");
};

/** "Attack · 62% win chance · est. 40 manpower", from the tile menu's own Launch Attack. */
export const attackStepCost = (step: Extract<EmptyTownsStep, { kind: "attack" }>): string =>
  [step.winChance?.startsWith("Attack ") ? step.winChance : ["Attack", step.winChance].filter(Boolean).join(" · "), step.cost]
    .filter(Boolean)
    .join(" · ");

/** `attr` is the data attribute the screen's click handler reads for the tile to open. */
export const emptyTownsHtml = (step: EmptyTownsStep | undefined, attr: string, wrapClass: string): string => {
  const button = (x: number, y: number, title: string, sub: string): string =>
    `<button type="button" class="empty-towns-step" ${attr}="${x},${y}"><b>${title}</b><small>${sub}</small></button>`;
  if (!step) return `<div class="${wrapClass}">No towns yet</div>`;
  if (step.kind === "redeploy") return `<div class="${wrapClass}">No towns · No land left<br><small>Redeploy calls down a new AFC</small></div>`;
  if (step.kind === "explore") return `<div class="${wrapClass}">No towns · None in reach${button(step.x, step.y, "Explore", "Find a town to take")}</div>`;
  const sub = step.kind === "expand" ? expandStepCost(step) : attackStepCost(step);
  const lead = step.kind === "attack" ? "No towns · No neutral town in reach" : "No towns yet";
  return `<div class="${wrapClass}">${lead}${button(step.x, step.y, `Take ${esc(step.name)}`, esc(sub))}</div>`;
};
