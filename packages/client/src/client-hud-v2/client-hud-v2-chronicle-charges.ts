// "Your charges" on the Chronicle's Ahead tab: each kept House Charge with its progress, a tap from the Charges
// screen. The only other ways in are a card button on the map and your own profile, and a playtester took 20 days
// to find them. It states the goal and how far along it is, never how to do it or where to go (owner rule), so
// houseChargeGarrisonTip stays on the Charges cards. It is not a decision, so it sits outside "Worth doing now".

import { HOUSE_CHARGES_KEPT, type HouseChargesPayload, type HouseChargeView } from "@border-empires/shared";
import { houseChargeProgress } from "../client-house-charges/client-house-charges-labels.js";
import { formatHouseChargeWhen } from "../client-house-charges/client-house-charges-status.js";

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "Held · Road complete: 9 tiles" once the goal is met, else the progress line the Charges card shows. */
const progressText = (charge: HouseChargeView): string => {
  const progress = houseChargeProgress(charge) ?? "";
  return charge.held ? ["Held", progress].filter(Boolean).join(" · ") : progress;
};

/** The whole row opens the Charges screen (screenClick in client-hud-v2-screens.ts). */
const rowHtml = (title: string, sub: string, held = false): string =>
  `<button type="button" class="v2c-agenda-row v2c-agenda-charge${held ? " v2c-agenda-charge-held" : ""}" data-v2-open-charges><span class="v2c-agenda-text"><span class="v2c-agenda-title">${esc(title)}</span>${sub ? `<span class="v2c-agenda-sub">${esc(sub)}</span>` : ""}</span><span class="v2c-agenda-go" aria-hidden="true">Charges ›</span></button>`;

/** "" until charges are dealt, and in a world with none. `formatWhen` is pinned only by tests. */
export const aheadChargesHtml = (
  payload: HouseChargesPayload | null | undefined,
  nowMs: number,
  formatWhen: (epochMs: number) => string = formatHouseChargeWhen
): string => {
  if (!payload || payload.charges.length === 0) return "";
  const kept = payload.charges.filter((charge) => charge.kept);
  const choosing = nowMs < payload.choiceClosesAt && payload.charges.length > HOUSE_CHARGES_KEPT;
  const choice = choosing ? `Keep ${HOUSE_CHARGES_KEPT} of ${payload.charges.length} · until ${formatWhen(payload.choiceClosesAt)}` : "";
  const rows = kept.length === 0
    ? rowHtml("None kept yet", choice)
    : `${kept.map((charge) => rowHtml(charge.title, progressText(charge), charge.held)).join("")}${choice ? `<div class="v2c-agenda-none">${esc(choice)}</div>` : ""}`;
  return `<div class="v2c-day">YOUR CHARGES</div>${rows}`;
};
