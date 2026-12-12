// The join card for a running Sector Contest (client-join-season-overlay.ts).
// GDD §6: before landing, the player sees the contest day, the manpower they
// land with and that difficulty is high (warningHtml), and chooses to land
// now or wait for the next contest (waitButtonHtml). While the join is in
// flight the card only shows the spinner and wait hint. The close button
// keeps the HUD reachable.
// sectorListHtml: the running Sector Contests (client-sector-list/); landDisabled
// when no landing site is left, so Land now cannot be pressed. fullByCap: every
// House place is taken. Land now then failed for everyone without a reserved
// place ("This Sector Contest is full"), yet was the card's big primary button
// (first-15 r4, pt-predator). Waiting is then the primary action, under a line
// that says why, and landing stays as a plain button for a reserved place.
export type JoinNowHtmlInput = {
  joining: boolean;
  waitHintHtml: string;
  warningHtml?: string;
  /** Builds the wait button; `primary` styles it as the card's main action. */
  waitButtonHtml?: (primary: boolean) => string;
  sectorListHtml?: string;
  landDisabled?: boolean;
  fullByCap?: boolean;
  /**
   * This page's sector, "Sector #004 · Imperial Sector", as its row in the sector list is titled. Shown above the
   * title so a player who came from an invite link sees which world Land now lands on (owner, 2026-12-11).
   */
  sectorTitle?: string;
};

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const FULL_LINE = '<p class="respawn-summary" data-join-full="cap">Every House place in this Sector Contest is taken. Wait for the next contest, or land if you hold a reserved place.</p>';

export const joinNowHtml = ({ joining, waitHintHtml, warningHtml = "", waitButtonHtml = () => "", sectorListHtml = "", landDisabled = false, fullByCap = false, sectorTitle }: JoinNowHtmlInput): string => {
  const waitFirst = fullByCap && !joining && !landDisabled;
  const buttonLabel = joining ? '<span class="season-lobby-join-spinner" aria-hidden="true"></span>Joining... setting up your empire' : landDisabled ? "This sector is full" : waitFirst ? "Land with a reserved place" : "Land now";
  const disabled = joining ? 'disabled aria-busy="true"' : landDisabled ? "disabled" : "";
  const landButton = `<button id="join-season-confirm" class="panel-btn${waitFirst ? "" : " season-lobby-lets-go-btn"}${joining ? " is-joining" : ""}" type="button" ${disabled}>${buttonLabel}</button>`;
  return `
    <div class="respawn-backdrop" id="join-season-backdrop"></div>
    <div class="respawn-modal card" role="dialog" aria-modal="true" aria-labelledby="join-season-title">
      ${joining ? "" : '<button id="join-season-close" class="guide-close-btn" type="button" aria-label="Close">×</button>'}
      <div class="respawn-modal-scroll">
        <div class="respawn-kicker" data-join-sector-title>${sectorTitle ? escapeHtml(sectorTitle) : "Sector Contest"}</div>
        <h2 id="join-season-title" class="respawn-title">${joining ? "Entering the Sector" : "Sector open"}</h2>
        ${joining ? "" : warningHtml}
        ${waitFirst ? FULL_LINE : ""}
        <section class="respawn-section respawn-actions">
          ${waitFirst ? waitButtonHtml(true) + landButton : landButton + (joining ? "" : waitButtonHtml(false))}
          ${waitHintHtml}
        </section>
        ${joining ? "" : sectorListHtml}
      </div>
    </div>
  `;
};
