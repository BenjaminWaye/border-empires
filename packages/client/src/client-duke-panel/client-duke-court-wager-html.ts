// The "Move Against the Court" card. A slider opens on tap so the irreversible wager gets a confirm step,
// and nothing editable shows while the decree is unavailable.
import { escapeHtml } from "./client-duke-escape.js";
import { courtWagerPreview, formatDuration } from "./client-duke-format.js";
import type { DukeStatus } from "./client-duke-types.js";

export const petitionReason = (status: DukeStatus, now: number): string | null => {
  if (status.court.fallen) return "The Court has fallen.";
  if (!status.court.canMoveAgainstCourt) return "Locked by the Court's offer.";
  if (!status.decree.ready && status.decree.readyAt !== null) return `You've used today's decree. Next in ${formatDuration(status.decree.readyAt - now)}.`;
  if (status.influence < status.court.minWager) return `You need at least ${status.court.minWager} Influence.`;
  return null;
};

export const wagerFillPercent = (value: number, min: number, max: number): number => (max > min ? Math.round(((value - min) / (max - min)) * 100) : 100);

export const clampWager = (amount: number, status: DukeStatus): number =>
  Math.min(Math.max(status.court.minWager, status.influence), Math.max(status.court.minWager, Math.floor(Number.isFinite(amount) ? amount : 0)));

const sliderHtml = (status: DukeStatus, amount: number): string => {
  const min = status.court.minWager;
  const max = Math.max(min, status.influence);
  const value = clampWager(amount, status);
  const preview = courtWagerPreview(value, status.influence, min, status.court.current);
  return `<div class="dk-wager" data-duke-court-wager-box>
        <div class="dk-wager-head"><span>Wager</span><b data-duke-court-wager-value>${value} Influence</b></div>
        <input type="range" min="${min}" max="${max}" step="1" value="${value}" style="--fill:${wagerFillPercent(value, min, max)}%" data-duke-court-wager aria-label="Influence to wager" aria-describedby="dk-wager-preview" />
        <div class="dk-wager-ends"><span>${min}</span><span>${max}</span></div>
        <p class="dk-wager-preview" id="dk-wager-preview" data-duke-court-wager-preview aria-live="polite">${escapeHtml(preview.text)}</p>
        <div class="dk-row">
          <button type="button" class="dk-btn" data-duke-court-move${preview.valid ? "" : " disabled"}>Wager ${value} Influence</button>
          <button type="button" class="dk-btn dk-btn-quiet" data-duke-court-cancel>Cancel</button>
        </div>
      </div>`;
};

export const dukeCourtWagerHtml = (status: DukeStatus, now: number, wager: number | null): string => {
  const reason = petitionReason(status, now);
  const upkeep = status.economy.developmentUpkeepPerCycle;
  const action = reason
    ? `<p class="dk-note dk-wager-blocked">${escapeHtml(reason)}</p>`
    : wager !== null
      ? sliderHtml(status, wager)
      : `<div class="dk-row"><button type="button" class="dk-btn" data-duke-court-open>Choose a wager</button></div>`;
  return `<section class="dk-card" data-duke-petition>
      <h4>Move Against the Court <small>your decree for the day</small></h4>
      <p class="dk-note">Wager Influence. Every 5 Influence lowers Court Strength by 1 and raises your Domain Weight by 1. It is spent either way.</p>
      <p class="dk-line">You have <b>${status.influence} Influence</b>. It also pays for development upkeep${upkeep > 0 ? ` (${upkeep} per Cycle now)` : ""}, and if it runs out Stability starts to drain.</p>
      ${action}
    </section>`;
};
