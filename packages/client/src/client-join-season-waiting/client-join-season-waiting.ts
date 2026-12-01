// The waiting view of the join card. "Wait for the next contest" used to
// close the card and leave the player on an empty, fogged map with no word of
// what happens next. It now switches the card to this view: the Sector
// Contests running now (with "Fund a new sector" always offered where funding
// is), the contest's Current Standings (the season-end screen's ledger,
// client-standings-html.ts) on a second tab, a way to be emailed when the next
// contest starts, and Land now in case the player changes their mind. It has
// no close button: an unjoined player's map is all fog, so there is nothing
// to close to. The join card's × leads here too.
//
// The email is the existing New Sector Contest email (season-start-notify.ts
// on the gateway), sent to every account with an email address and the
// seasonStart preference on. So the button only turns that preference on;
// a guest is sent to save their empire first, and an account with no email
// address is told so.

export type WaitingEmailStatus = "on" | "off" | "guest" | "no-email";

export type WaitingEmailInput = { authIsGuest: boolean; authEmail: string; seasonStartEmailOn: boolean };

export const waitingEmailStatus = ({ authIsGuest, authEmail, seasonStartEmailOn }: WaitingEmailInput): WaitingEmailStatus => {
  if (authIsGuest) return "guest";
  if (!authEmail.trim()) return "no-email";
  return seasonStartEmailOn ? "on" : "off";
};

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export const waitingEmailHtml = (status: WaitingEmailStatus, authEmail: string): string => {
  if (status === "on") return `<p class="respawn-summary" data-join-waiting-email="on">We'll email <strong>${escapeHtml(authEmail.trim())}</strong> when the next Sector Contest starts.</p>`;
  if (status === "off") return `<button id="join-waiting-email" class="panel-btn" type="button">Email me when the next contest starts</button>`;
  if (status === "guest") return `<button id="join-waiting-save" class="panel-btn" type="button">Save your empire to get an email</button>`;
  return `<p class="respawn-summary" data-join-waiting-email="none">Your sign-in has no email address, so we can't email you.</p>`;
};

export type JoinWaitingTab = "sectors" | "standings";

/**
 * `sectorsTab: false` on the Sector Map, which is itself the list of sectors: Standings alone, with no tab bar.
 * fullByCap: every House place is taken, so landing works only with a reserved place (client-join-now-html.ts).
 */
export type JoinWaitingHtmlInput = { emailHtml: string; sectorListHtml: string; standingsHtml: string; landDisabled: boolean; fullByCap?: boolean; tab: JoinWaitingTab; sectorsTab?: boolean };

const tabButton = (tab: JoinWaitingTab, label: string, active: JoinWaitingTab): string =>
  `<button class="se-tab${tab === active ? " is-active" : ""}" type="button" role="tab" aria-selected="${tab === active}" data-join-waiting-tab="${tab}">${label}</button>`;

const tabPanel = (tab: JoinWaitingTab, html: string, active: JoinWaitingTab): string =>
  `<div class="se-tab-panel${tab === active ? " is-active" : ""}" role="tabpanel" data-join-waiting-panel="${tab}">${html}</div>`;

const landLabel = (landDisabled: boolean, fullByCap: boolean): string =>
  landDisabled ? "This sector is full" : fullByCap ? "Land with a reserved place" : "Land now instead";

export const joinWaitingHtml = ({ emailHtml, sectorListHtml, standingsHtml, landDisabled, fullByCap = false, tab, sectorsTab = true }: JoinWaitingHtmlInput): string => `
    <div class="respawn-backdrop" id="join-season-backdrop"></div>
    <div class="respawn-modal card join-waiting" role="dialog" aria-modal="true" aria-labelledby="join-season-title">
      <div class="respawn-modal-scroll">
        <div class="respawn-kicker">Sector Contest</div>
        <h2 id="join-season-title" class="respawn-title">Waiting for the next contest</h2>
        <section class="respawn-section respawn-actions">
          ${emailHtml}
          <button id="join-season-confirm" class="panel-btn" type="button" ${landDisabled ? "disabled" : ""}>${landLabel(landDisabled, fullByCap)}</button>
        </section>
        ${sectorsTab ? `<nav class="se-tab-bar" role="tablist">${tabButton("sectors", "Sectors", tab)}${tabButton("standings", "Standings", tab)}</nav>` : ""}
        ${sectorsTab ? tabPanel("sectors", sectorListHtml || '<p class="respawn-summary">No other Sector Contests are running.</p>', tab) : ""}
        ${tabPanel("standings", standingsHtml || '<p class="respawn-summary">No standings yet.</p>', sectorsTab ? tab : "standings")}
      </div>
    </div>
  `;
