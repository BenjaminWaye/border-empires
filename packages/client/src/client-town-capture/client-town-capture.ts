import { manpowerPerBatch, regimentCapacityForTier, manpowerRegenWeightForSettlementIndex, terrainAdjustedTownManpower, townTerrainModifiers, type TownTerrainProfileId } from "@border-empires/shared";
import { SETTLEMENT_BASE_GOLD_PER_MIN, TOWN_BASE_GOLD_PER_MIN, townPopulationMultiplier, townUpkeepPerDay } from "@border-empires/game-domain";
import { occupationSurveyController, type OccupationSurveyReport } from "../client-occupation-survey.js";
import { townCharacterLabelForProfile } from "../client-town-terrain-modifiers/client-town-terrain-modifiers.js";
import { enqueueFullscreenCard } from "../client-fullscreen-card-queue/client-fullscreen-card-queue.js";
import { capturedTownFoodText, garrisonCapturedTown, townCaptureGarrisonStatus, type TownCaptureGarrisonStatus } from "./client-town-capture-garrison.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { firstSightAttr } from "../client-hud-explain/client-hud-explain-terms.js";

type TownPopulationTier = "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";

export type TownCaptureInfo = {
  x: number;
  y: number;
  townName: string;
  populationTier: TownPopulationTier;
  terrainProfile: TownTerrainProfileId;
  coastal: boolean;
  population: number;
  maxPopulation: number;
  /** The viewer's own House. The card only ever shows the viewer's own capture, so it addresses them as "you", never by this name. */
  empireName: string;
  /** Count of the player's other already-settled towns, used to estimate manpower regen weight. */
  ownedTownCount: number;
  /** True when combat destroyed the town on capture (SETTLEMENT-tier towns don't survive an attack) — no manpower was actually gained. */
  destroyed: boolean;
  surveyReports?: OccupationSurveyReport[];
  onJumpToTown: () => void;
  /** Set by showTownCaptureOverlay: the town's garrison state when it was captured (townCaptureCardStale). */
  garrisonAtCapture?: TownCaptureGarrisonStatus | undefined;
};

const tierLabel = (tier: TownPopulationTier): string =>
  tier === "METROPOLIS" ? "Monumental City"
    : tier === "GREAT_CITY" ? "Great City"
    : tier === "SETTLEMENT" ? "Settlement"
    : tier === "TOWN" ? "Town"
    : "City";

/** A deal being drafted (client-diplomacy-trade.ts). The capture card waits for it to close. */
const DEAL_OPEN_SELECTOR = ".diplomacy-trade-overlay";
const DEAL_CHECK_MS = 1_000;

// One card waits at most; a newer capture replaces it (multi-town batches already show one card).
let waiting: { info: TownCaptureInfo; timer: ReturnType<typeof setInterval> } | undefined;

/**
 * Shows the capture card, or holds it while a deal is open: the card used to pop up over the
 * deal screen mid-draft, and the draft was lost (2026-11-14 playtest). It appears once the deal closes.
 */
export const showTownCaptureOverlay = (info: TownCaptureInfo): void => {
  info = { ...info, garrisonAtCapture: info.destroyed ? undefined : townCaptureGarrisonStatus(info.x, info.y) };
  if (!document.querySelector(DEAL_OPEN_SELECTOR)) {
    presentTownCaptureOverlay(info);
    return;
  }
  // Keep the occupation survey popup off the deal too, as the card itself would (it ends with the card).
  occupationSurveyController.beginCapture();
  if (waiting) {
    waiting.info = info;
    return;
  }
  const timer = setInterval(() => {
    if (!waiting || document.querySelector(DEAL_OPEN_SELECTOR)) return;
    const next = waiting.info;
    clearInterval(waiting.timer);
    waiting = undefined;
    presentTownCaptureOverlay(next);
  }, DEAL_CHECK_MS);
  waiting = { info, timer };
};

/**
 * The card waits behind open sheets, other cards and deals, sometimes for minutes. A town the player garrisoned in
 * that time is one they already know is theirs: "You captured this town" then read as wrong, over a town they had
 * just garrisoned from the Towns list (first-15 playtest round 2). Such a card is dropped.
 */
export const townCaptureCardStale = (atCapture: TownCaptureGarrisonStatus | undefined, now: TownCaptureGarrisonStatus | undefined): boolean => {
  if (atCapture?.status !== "ungarrisoned") return false;
  if (now?.status === "garrisoned") return true;
  // Auto-garrison sends one by itself within moments of the capture, so "on its way" is only the player's own doing
  // when auto-garrison was off: with it on, a card held for a moment must still celebrate the capture.
  return now?.status === "on_its_way" && !atCapture.auto;
};

// Behind any other full-screen card (waystation, survey) rather than over it: one card at a time.
const presentTownCaptureOverlay = (info: TownCaptureInfo): void =>
  enqueueFullscreenCard({
    key: "town-capture",
    show: (close) => {
      if (!townCaptureCardStale(info.garrisonAtCapture, townCaptureGarrisonStatus(info.x, info.y))) return mountTownCaptureOverlay(info, close);
      // Nobody read its survey clues: release the popup hold and leave them to present on their own.
      occupationSurveyController.endCapture([]);
      return undefined;
    }
  });

const mountTownCaptureOverlay = (info: TownCaptureInfo, close: () => void): HTMLElement => {
  const existing = document.getElementById("town-capture-overlay");
  if (existing) existing.remove();

  const overlay = document.createElement("div");
  overlay.id = "town-capture-overlay";
  // Read live: the card may show minutes after the capture, by when the town may be garrisoned or lost.
  overlay.innerHTML = overlayHtml(info, info.destroyed ? undefined : townCaptureGarrisonStatus(info.x, info.y));
  occupationSurveyController.beginCapture();

  injectStyles();
  document.body.appendChild(overlay);

  overlay.style.display = "grid";

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    dismiss();
  };
  const dismiss = (): void => {
    window.removeEventListener("keydown", onKeyDown, true);
    if (!overlay.isConnected) return;
    // The card listed these clues; closing it reads them, so their survey popups must not follow.
    occupationSurveyController.endCapture(info.destroyed ? [] : info.surveyReports ?? []);
    overlay.remove();
    close();
  };
  window.addEventListener("keydown", onKeyDown, true);

  overlay.querySelector("#town-capture-close")?.addEventListener("click", dismiss);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) dismiss(); });
  overlay.querySelector("#town-capture-garrison")?.addEventListener("click", () => {
    // Selecting the town is the jump; off to the town either way, where its screen shows the Garrison
    // button's state (cost, or why it was refused).
    if (!garrisonCapturedTown(info.x, info.y, info.onJumpToTown)) info.onJumpToTown();
    dismiss();
  });
  overlay.querySelector("#town-capture-jump")?.addEventListener("click", () => {
    info.onJumpToTown();
    dismiss();
  });
  return overlay;
};

const overlayHtml = (info: TownCaptureInfo, garrison: TownCaptureGarrisonStatus | undefined): string => {
  const surveyReports = info.surveyReports ?? [];
  const tier = tierLabel(info.populationTier);
  const townName = info.townName || tier;
  const populationLabel = Math.round(info.population).toLocaleString();
  const maxPopulationLabel = Math.round(info.maxPopulation).toLocaleString();

  const statsHtml = info.destroyed
    ? `
        <div id="town-capture-stats" class="town-capture-stats-single">
          <div class="town-capture-stat">
            <div class="town-capture-stat-label">Population Lost</div>
            <div class="town-capture-stat-value">${populationLabel}<span class="town-capture-stat-suffix">/${maxPopulationLabel}</span></div>
          </div>
        </div>
        <div id="town-capture-note">This settlement was leveled in the attack — its population dispersed rather than joining your empire. The tile is now yours to resettle.</div>`
    : (() => {
        const terrain = townTerrainModifiers(info.terrainProfile, info.coastal);
        const manpower = terrainAdjustedTownManpower(info.populationTier, info.terrainProfile, info.coastal);
        const manpowerCapAdded = manpower.cap;
        const manpowerRegenAdded = manpower.regenPerMinute * manpowerRegenWeightForSettlementIndex(info.ownedTownCount);
        // A captured city raised the limit from 9 to 11 regiments and nothing said so (playtest 2026-12-30, pt-predator).
        const regimentsAdded = flagsFillFromRegimentsOnly() ? regimentCapacityForTier(info.populationTier) : 0;
        const isSettlement = info.populationTier === "SETTLEMENT";
        const standardGoldProductionBase = isSettlement
          ? SETTLEMENT_BASE_GOLD_PER_MIN
          : TOWN_BASE_GOLD_PER_MIN * townPopulationMultiplier(info.populationTier);
        const goldProductionBase = standardGoldProductionBase * terrain.goldMultiplier;
        const terrainPercent = (value: number): string => `${value >= 1 ? "+" : "-"}${Math.round(Math.abs(value - 1) * 100)}%`;
        const characterName = townCharacterLabelForProfile(info.terrainProfile, info.coastal);
        return `
        <section id="town-capture-character">
          <div class="town-capture-character-kicker">Civic Character</div>
          <div class="town-capture-character-name">${characterName}</div>
          <div class="town-capture-character-detail">${terrainPercent(terrain.goldMultiplier)} coin · ${terrainPercent(terrain.manpowerCapacityMultiplier)} manpower capacity · ${terrainPercent(terrain.manpowerRegenerationMultiplier)} manpower regeneration</div>
        </section>
        <div id="town-capture-stats">
          <div class="town-capture-stat">
            <div class="town-capture-stat-label">Population</div>
            <div class="town-capture-stat-value">${populationLabel}<span class="town-capture-stat-suffix">/${maxPopulationLabel}</span></div>
          </div>
          <div class="town-capture-stat">
            <div class="town-capture-stat-label">Coin Production</div>
            <div class="town-capture-stat-value${isSettlement ? " town-capture-stat-positive" : ""}">${isSettlement ? "+" : ""}${(goldProductionBase * 1440).toFixed(1)}<span class="town-capture-stat-suffix">/day</span></div>
            <div class="town-capture-stat-detail">${isSettlement ? "" : `Once it has a Manufactory · upkeep ${townUpkeepPerDay(info.populationTier)}/day from now`}</div>
          </div>
          <div class="town-capture-stat">
            <div class="town-capture-stat-label">Manpower Cap</div>
            <div class="town-capture-stat-value town-capture-stat-positive">+${manpowerCapAdded.toLocaleString()}</div>
            <div class="town-capture-stat-detail">${terrainPercent(terrain.manpowerCapacityMultiplier)} terrain</div>
          </div>
          <div class="town-capture-stat">
            <div class="town-capture-stat-label">Manpower Regen</div>
            <div class="town-capture-stat-value town-capture-stat-positive">+${Math.round(manpowerPerBatch(manpowerRegenAdded))}<span class="town-capture-stat-suffix"> per batch</span></div>
            <div class="town-capture-stat-detail">${terrainPercent(terrain.manpowerRegenerationMultiplier)} terrain</div>
          </div>
          ${regimentsAdded > 0 ? `<div class="town-capture-stat">
            <div class="town-capture-stat-label">Regiment Limit</div>
            <div class="town-capture-stat-value town-capture-stat-positive">+${regimentsAdded}</div>
            <div class="town-capture-stat-detail">once garrisoned</div>
          </div>` : ""}
        </div>
        ${garrisonNoteHtml(garrison, capturedTownFoodText(info.x, info.y))}`;
      })();
  const surveyHtml = !info.destroyed && surveyReports.length > 0
    ? `<section id="town-capture-survey"><div class="town-capture-survey-kicker">Occupation intelligence secured</div><p>Local records and coerced guides identified strategic extraction prospects near this town.</p>${surveyReports.map((report) => `<div class="town-capture-survey-report">${escapeHtml(report.text)}</div>`).join("")}</section>`
    : "";

  return `
    <div id="town-capture-backdrop"></div>
    <div id="town-capture-modal">
      <div id="town-capture-hero">${artSvg}
        <div id="town-capture-hero-fade"></div>
        <div id="town-capture-eyebrow">${info.destroyed ? "Settlement Razed by You" : "Town Captured"}</div>
        <div id="town-capture-name">${escapeHtml(townName)}</div>
        <div id="town-capture-meta">${escapeHtml(tier)} &middot; (${info.x}, ${info.y})</div>
      </div>
      <button id="town-capture-close" class="town-capture-close-btn" type="button" aria-label="Close">&#10005;</button>
      <div id="town-capture-body">
        <div id="town-capture-owner">${
          info.destroyed
            ? "You captured this tile. Your attack leveled the settlement."
            : "You captured this town."
        }</div>
        ${statsHtml}
        ${surveyHtml}
      </div>
      <div id="town-capture-footer">
        ${garrison?.status === "ungarrisoned" ? `<button id="town-capture-garrison" class="v2s-btn v2s-btn-primary town-capture-garrison-btn" type="button"${firstSightAttr("garrison")}>Garrison now</button>` : ""}
        <button id="town-capture-jump" class="v2s-btn town-capture-jump-btn" type="button">Jump to Town</button>
      </div>
    </div>`;
};

const OUTPUT_NOTE = "Build on its plots for more.";
const BASE_OUTPUT_NOTE = "Starts once garrisoned.";

/** Ungarrisoned is the state that costs the player: it gets a warning, not the closing footnote. */
const garrisonNoteHtml = (garrison: TownCaptureGarrisonStatus | undefined, food: string | undefined): string => {
  if (garrison?.status === "ungarrisoned") {
    // Auto-garrison still waits on coin and manpower, so the warning and button stay; the line says it's on.
    const detail = garrison.auto ? "Auto-garrison picks it up once you can afford it." : "No coin or manpower until you garrison it.";
    return `<div id="town-capture-garrison-warning" role="status"><strong>Not garrisoned</strong><span>${detail}</span>${food ? `<span>${food}</span>` : ""}</div>`;
  }
  if (garrison?.status === "on_its_way") return `<div id="town-capture-note">Garrison on its way: coin and manpower start once it lands.</div>`;
  return `<div id="town-capture-note">${garrison?.status === "garrisoned" ? OUTPUT_NOTE : BASE_OUTPUT_NOTE}</div>`;
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

let injected = false;
const injectStyles = (): void => {
  if (injected) return;
  injected = true;
  const style = document.createElement("style");
  style.textContent = styles;
  document.head.appendChild(style);
};

const styles = `
#town-capture-overlay {
  position: fixed; inset: 0; display: none; place-items: center; z-index: 32;
  padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
}
#town-capture-backdrop {
  position: absolute; inset: 0; background: rgba(10, 6, 1, 0.72); backdrop-filter: blur(4px);
}
#town-capture-modal {
  position: relative; display: grid; grid-template-rows: auto minmax(0, 1fr) auto;
  width: min(520px, 100%); max-height: 100%; border-radius: 20px; overflow: hidden;
  border: 1px solid rgba(230, 178, 106, 0.32);
  background: linear-gradient(180deg, rgba(24,17,10,0.98), rgba(14,10,6,0.98));
  box-shadow: 0 28px 80px rgba(0,0,0,0.5), 0 0 60px rgba(214,150,68,0.14);
  color: #fbf3e6;
  animation: townCaptureEnter 0.4s cubic-bezier(0.16,1,0.3,1) both;
}
#town-capture-hero { position: relative; width: 100%; height: 168px; overflow: hidden; }
#town-capture-hero svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#town-capture-hero-fade {
  position: absolute; inset: 0;
  background: linear-gradient(180deg, rgba(20,13,6,0) 40%, rgba(15,10,5,0.92) 100%);
}
#town-capture-eyebrow {
  position: absolute; left: 20px; top: 16px; font-size: 11px; font-weight: 800; letter-spacing: 0.18em;
  text-transform: uppercase; color: rgba(255, 214, 148, 0.92);
  text-shadow: 0 2px 6px rgba(0,0,0,0.6);
}
#town-capture-name {
  position: absolute; left: 20px; bottom: 30px; right: 20px; font-size: 24px; font-weight: 800;
  letter-spacing: -0.02em; line-height: 1.1; text-shadow: 0 2px 10px rgba(0,0,0,0.7);
}
#town-capture-meta {
  position: absolute; left: 20px; bottom: 12px; font-size: 12.5px; font-weight: 600;
  color: rgba(255, 232, 197, 0.86); text-shadow: 0 2px 8px rgba(0,0,0,0.7);
}
.town-capture-close-btn {
  position: absolute; top: 12px; right: 12px;
  display: inline-flex; align-items: center; justify-content: center;
  width: 30px; height: 30px; border-radius: 999px;
  border: 1px solid rgba(255,224,180,0.4); background: rgba(20,13,6,0.56);
  color: #fbf3e6; font-size: 13px; font-weight: 800; line-height: 1; cursor: pointer;
}
.town-capture-close-btn:hover { background: rgba(30,20,10,0.78); }
#town-capture-body {
  display: grid; align-content: start; gap: 14px; padding: 18px 22px 14px;
  min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
}
#town-capture-footer {
  display: flex; gap: 10px; padding: 10px 22px 18px;
  border-top: 1px solid rgba(230, 178, 106, 0.16);
}
#town-capture-owner {
  font-size: 14px; color: rgba(240, 224, 200, 0.86);
}
#town-capture-owner strong { color: #ffd68f; font-weight: 800; }
#town-capture-character {
  display: grid; gap: 3px; padding: 11px 13px; border-radius: 12px;
  border: 1px solid rgba(125, 191, 204, 0.32); background: linear-gradient(135deg, rgba(30, 61, 67, 0.5), rgba(81, 48, 22, 0.35));
}
.town-capture-character-kicker { color: #98d8df; font-size: 10px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; }
.town-capture-character-name { color: #fff0cc; font-size: 16px; font-weight: 800; }
.town-capture-character-detail { color: rgba(224, 237, 225, 0.74); font-size: 11.5px; line-height: 1.4; }
#town-capture-stats {
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px;
}
#town-capture-stats.town-capture-stats-single {
  grid-template-columns: 1fr;
}
.town-capture-stat {
  display: grid; gap: 4px; padding: 10px 12px; border-radius: 12px;
  border: 1px solid rgba(230, 178, 106, 0.2); background: rgba(255, 214, 148, 0.06);
}
.town-capture-stat-label {
  font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;
  color: rgba(230, 200, 160, 0.72);
}
.town-capture-stat-value { font-size: 16px; font-weight: 800; color: #fbf3e6; }
.town-capture-stat-suffix { font-size: 11px; font-weight: 600; color: rgba(240,224,200,0.6); margin-left: 1px; }
.town-capture-stat-positive { color: #a9e8a0; }
.town-capture-stat-detail { color: rgba(230, 214, 195, 0.62); font-size: 10.5px; line-height: 1.3; }
#town-capture-note {
  font-size: 12.5px; line-height: 1.5; color: rgba(230, 214, 195, 0.7);
}
#town-capture-garrison-warning {
  display: grid; gap: 2px; padding: 10px 13px; border-radius: 12px;
  border: 1px solid rgba(240, 168, 69, 0.6); background: rgba(160, 92, 20, 0.22);
  font-size: 12.5px; line-height: 1.4; color: rgba(255, 228, 190, 0.86);
}
#town-capture-garrison-warning strong {
  color: #f0b04f; font-size: 11px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase;
}
/* Garrison now / Jump to Town are the shared .v2s-btn-primary / .v2s-btn; the pulse is the only extra. */
.town-capture-garrison-btn { animation: townCaptureGarrisonPulse 1.8s ease-in-out infinite; }
@keyframes townCaptureGarrisonPulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(240, 176, 79, 0.45); }
  50% { box-shadow: 0 0 0 6px rgba(240, 176, 79, 0); }
}
@media (prefers-reduced-motion: reduce) { .town-capture-garrison-btn { animation: none; } }
#town-capture-survey {
  display: grid; gap: 7px; padding: 12px 13px; border: 1px solid rgba(123,205,255,0.28);
  border-radius: 10px; background: linear-gradient(145deg, rgba(19,42,57,0.55), rgba(28,17,43,0.5));
}
.town-capture-survey-kicker { color: #9be3ff; font: 700 10px/1.2 var(--sp-font-display); letter-spacing: .1em; text-transform: uppercase; }
#town-capture-survey p { margin: 0; color: rgba(232,247,255,0.72); font-size: 12px; line-height: 1.4; }
.town-capture-survey-report { padding-top: 5px; color: #e8f7ff; font-size: 12px; line-height: 1.35; }
@media (max-width: 520px) {
  #town-capture-hero { height: 140px; }
  #town-capture-body { padding: 14px 16px 12px; }
  #town-capture-footer { padding: 10px 16px 14px; }
  .town-capture-jump-btn, .town-capture-garrison-btn { flex: 1; }
  #town-capture-name { font-size: 20px; }
  #town-capture-stats { grid-template-columns: 1fr 1fr; gap: 8px; }
  .town-capture-stat { padding: 8px 8px; }
  .town-capture-stat-value { font-size: 14px; }
}
@media (max-height: 720px) {
  #town-capture-hero { height: 104px; }
}
@keyframes townCaptureEnter {
  0% { opacity: 0; transform: scale(0.9) translateY(14px); }
  100% { opacity: 1; transform: scale(1) translateY(0); }
}`;

const artSvg = `<svg viewBox="0 0 520 168" preserveAspectRatio="xMidYMid slice" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="tcSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#3a2413"/>
      <stop offset="55%" stop-color="#7a4a24"/>
      <stop offset="100%" stop-color="#c9863f"/>
    </linearGradient>
    <radialGradient id="tcSun" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffe6a8"/>
      <stop offset="100%" stop-color="#ffbb5c" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="0" y="0" width="520" height="168" fill="url(#tcSky)"/>
  <circle cx="410" cy="52" r="60" fill="url(#tcSun)"/>
  <circle cx="410" cy="52" r="22" fill="#ffe3a3" opacity="0.9"/>
  <g stroke="#ffe3a3" stroke-width="3" opacity="0.55">
    <line x1="410" y1="18" x2="410" y2="6"/>
    <line x1="410" y1="86" x2="410" y2="98"/>
    <line x1="378" y1="52" x2="366" y2="52"/>
    <line x1="442" y1="52" x2="454" y2="52"/>
    <line x1="386" y1="28" x2="378" y2="20"/>
    <line x1="434" y1="76" x2="442" y2="84"/>
    <line x1="434" y1="28" x2="442" y2="20"/>
    <line x1="386" y1="76" x2="378" y2="84"/>
  </g>
  <path d="M0 118 Q120 96 260 112 T520 100 V168 H0 Z" fill="#2a1a0d" opacity="0.9"/>
  <g fill="#1c110a">
    <rect x="24" y="96" width="34" height="44" />
    <polygon points="20,96 62,96 41,76" />
    <rect x="66" y="108" width="26" height="32" />
    <polygon points="63,108 95,108 79,92" />
    <rect x="118" y="86" width="30" height="54" />
    <polygon points="114,86 152,86 133,64" />
    <rect x="154" y="102" width="22" height="38" />
    <circle cx="165" cy="94" r="9" fill="none" stroke="#1c110a" stroke-width="3"/>
    <rect x="212" y="70" width="20" height="70" />
    <polygon points="207,70 237,70 222,50" />
    <rect x="238" y="98" width="30" height="42" />
    <polygon points="234,98 272,98 253,80" />
    <rect x="300" y="90" width="26" height="50" />
    <polygon points="296,90 330,90 313,70" />
    <rect x="330" y="106" width="22" height="34" />
    <rect x="360" y="94" width="28" height="46" />
    <polygon points="356,94 392,94 374,74" />
  </g>
  <g stroke="#0f0904" stroke-width="3" fill="none" opacity="0.85">
    <path d="M30 96 V70"/>
    <path d="M76 108 V88"/>
    <path d="M340 106 V82"/>
  </g>
  <g fill="#0f0904" opacity="0.5">
    <ellipse cx="30" cy="64" rx="9" ry="5"/>
    <ellipse cx="76" cy="82" rx="8" ry="4"/>
    <ellipse cx="340" cy="76" rx="9" ry="5"/>
  </g>
  <g fill="#0f0904" opacity="0.75">
    <circle cx="222" cy="62" r="5"/>
    <circle cx="165" cy="94" r="2.4"/>
  </g>
  <path d="M0 150 Q140 130 260 146 T520 134 V168 H0 Z" fill="#150c06"/>
</svg>`;
