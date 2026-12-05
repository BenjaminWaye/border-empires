// The Charges panel's cards (owner 2026-11-19: "put the description on the
// cards"). Each charge is one full-width trading card the player scrolls
// through: title and difficulty, art, type and rarity, then
// the objective (a kept card also shows the Domain score it banks if held at the
// crowning), progress and status, then the House's reason for the charge last
// (it is the first thing cut when a card's text runs long), with
// Keep and Show on map on the card itself. Replaces the separate card table and
// details list.
import { houseChargeDomain, houseChargePips, type HouseChargeView } from "@border-empires/shared";
import { houseChargeCardArtSvg, houseChargeCardBackHtml } from "./client-house-charge-cards.js";
import { HOUSE_CHARGE_KIND_LABEL, HOUSE_CHARGE_RARITY_LABEL, houseChargeLetter, houseChargeGarrisonTip, houseChargeObjective, houseChargeProgress } from "./client-house-charges-labels.js";
import { houseChargeHeldStatus } from "./client-house-charges-status.js";
import "./client-house-charge-cards.css";
import "./client-house-charges-deck.css";
import "./client-house-charges-deck-motion.css";
import { firstSightAttr } from "../client-hud-explain/client-hud-explain-terms.js";

export type HouseChargeDeckCardOptions = {
  /** The keep choice is open: the card carries a Keep button. */
  readonly choosing: boolean;
  /** Kept in the player's current draft (while choosing). */
  readonly ticked: boolean;
  /** Highlighted on the map: Show on map reads Hide on map. */
  readonly focused: boolean;
  readonly scoutHint: string | undefined;
  readonly formatWhen: (epochMs: number) => string;
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const statusHtml = (charge: HouseChargeView, options: HouseChargeDeckCardOptions): string => {
  const { choosing, ticked, formatWhen } = options;
  // While choosing, the status follows the draft so a swap reads at a glance before it is saved.
  if (choosing && ticked !== charge.kept) return `<p class="hcd-status is-pending">${ticked ? "Will be kept" : "Will be dropped"}</p>`;
  const status = houseChargeHeldStatus(charge, formatWhen);
  if (status.kind === "held") return `<p class="hcd-status is-held">${esc(status.text)}</p>`;
  if (!charge.kept) return "";
  return `<p class="hcd-status${status.kind === "lost" ? " is-lost" : ""}">${esc(status.text)}</p>`;
};

/** One charge as a full-width card. Keep uses `data-house-charge-pick`, Show on map `data-house-charge-jump`. */
export const houseChargeDeckCardHtml = (charge: HouseChargeView, options: HouseChargeDeckCardOptions): string => {
  const { choosing, ticked, focused, scoutHint } = options;
  // `renown` is the charge's difficulty pips, scored when it is dealt (house-charge-difficulty.ts); each pip banks +1 Domain (older charges: by rarity).
  const difficulty = houseChargePips(charge.renown);
  const domain = houseChargeDomain(charge);
  const kept = choosing ? ticked : charge.kept;
  const progress = houseChargeProgress(charge);
  const garrisonTip = houseChargeGarrisonTip(charge);
  // Owner 2026-12-05: a held charge read only as small green text; it now carries a stamp across its art.
  // While choosing it follows the draft, so a held charge being set aside loses its stamp with its glow.
  const held = kept && charge.kept && charge.held;
  const broken = kept && charge.kept && !charge.held && charge.lostAt !== undefined;
  // aria-hidden: the status line below says the same thing in words ("Held since …", "Broken …").
  const stamp = held ? '<span class="hcd-stamp is-held" aria-hidden="true">✓ Held</span>' : broken ? '<span class="hcd-stamp is-broken" aria-hidden="true">Broken</span>' : "";
  const keep = choosing
    ? `<button type="button" class="hcd-keep${ticked ? " is-kept" : ""}" data-house-charge-pick="${esc(charge.id)}" aria-pressed="${ticked}" aria-label="${esc(charge.title)}: ${ticked ? "kept. Tap to set it aside" : "set aside. Tap to keep it"}">${ticked ? "✦ Kept" : "Tap to keep"}</button>`
    : "";
  return `<article class="hc-card hcd-card kind-${charge.kind.toLowerCase()} rarity-${charge.rarity.toLowerCase()}${kept ? " is-kept" : " is-unkept"}${held ? " is-held" : ""}">
    <div class="hc-frame">
      <div class="hc-bar"><span class="hc-name">${esc(charge.title)}</span><span class="hc-pips" title="Difficulty ${difficulty} of 4" aria-label="Difficulty ${difficulty} of 4">${"◆".repeat(difficulty)}</span></div>
      <div class="hc-art">${houseChargeCardArtSvg({ kind: charge.kind })}${stamp}</div>
      <div class="hc-bar hc-type"><span>${HOUSE_CHARGE_KIND_LABEL[charge.kind]}</span><span class="hcd-reward"${kept ? firstSightAttr("domain") : ""}>✦ ${HOUSE_CHARGE_RARITY_LABEL[charge.rarity]}${kept ? ` · +${domain} Domain` : ""}</span></div>
      <div class="hc-text">
        <p class="hcd-objective">${esc(houseChargeObjective(charge))}</p>
        ${progress ? `<p class="hcd-progress">${esc(progress)}</p>` : ""}
        ${scoutHint ? `<p class="hcd-progress is-scout">${esc(scoutHint)}</p>` : ""}
        ${garrisonTip && !choosing ? `<p class="hcd-progress is-tip">${esc(garrisonTip)}</p>` : ""}
        ${statusHtml(charge, options)}
        <p class="hc-flavour">“${esc(houseChargeLetter(charge))}”</p>
      </div>
      <div class="hcd-foot">${keep}<button class="hcd-map${focused ? " is-active" : ""}" type="button" data-house-charge-jump="${esc(charge.id)}" aria-pressed="${focused}">${focused ? "Hide on map" : "Show on map"}</button></div>
    </div>
    <div class="hcd-back" aria-hidden="true">${houseChargeCardBackHtml()}</div>
  </article>`;
};

/** How long the draw from the deck runs when the panel opens (the last card's delay plus its turn). */
export const HOUSE_CHARGES_DRAW_MS = 1_200;

/** The House's charges as a scrolling column of cards; `dealing` draws them from the deck one by one and turns them over. */
export const houseChargesDeckHtml = (cards: readonly string[], dealing: boolean): string =>
  `<div class="hcd-deck${dealing ? " is-dealing" : ""}">${cards.join("")}</div>`;
