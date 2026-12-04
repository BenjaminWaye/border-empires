// The join card takes over the whole screen (client-join-season-overlay.ts
// hides every other #hud child), so Settings > Log Out is out of reach until
// the player lands. Someone signed in with the wrong account could only land
// on it or reload into the same session. Every branch of the card now ends
// with who is signed in and a Switch account button, which runs the same
// log out as Settings (logOutWithGuestWarning in
// client-hud/client-account-settings-controls.ts).

/** authUserLabel (display name, client-auth-ui.ts) names an account that has no email address. */
export type JoinAccountInput = { authEmail: string; authIsGuest: boolean; authUserLabel?: string };

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const whoHtml = ({ authEmail, authIsGuest, authUserLabel = "" }: JoinAccountInput): string => {
  if (authIsGuest) return "Playing as a guest";
  const email = authEmail.trim() || authUserLabel.trim();
  // One line, cut off with an ellipsis when long; the full address is in the tooltip.
  return email ? `Signed in as <strong class="join-season-account-email" title="${escapeHtml(email)}">${escapeHtml(email)}</strong>` : "Signed in";
};

// A guest has no account to switch back to, and the confirm that follows says "Log out?".
const buttonLabel = ({ authIsGuest }: JoinAccountInput): string => (authIsGuest ? "Log out" : "Switch account");

export const joinAccountFooterHtml = (input: JoinAccountInput): string =>
  `<p class="join-season-account" data-join-account>${whoHtml(input)} <button class="join-season-account-switch" type="button" data-join-logout>${buttonLabel(input)}</button></p>`;

/**
 * Adds the footer to the card just painted and wires its button. Anchored on
 * #join-season-title, which only this sector's card has: in map mode another
 * sector's card can be the one on screen (client-sector-map-join.ts).
 */
export const appendJoinAccountFooter = (overlayEl: HTMLElement, input: JoinAccountInput, logOut: (() => void) | undefined): void => {
  if (!logOut) return;
  const scroll = overlayEl.querySelector("#join-season-title")?.closest(".respawn-modal-scroll");
  if (!scroll || scroll.querySelector("[data-join-account]")) return;
  scroll.insertAdjacentHTML("beforeend", joinAccountFooterHtml(input));
  const button = scroll.querySelector<HTMLButtonElement>("[data-join-logout]");
  if (button) button.onclick = () => logOut();
};
