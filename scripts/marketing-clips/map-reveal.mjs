// Runs inside the game page (page.evaluate), so it must be self-contained:
// no imports, no closures over module scope.
//
// Turns on the full-map reveal if this account is the fog admin. The reveal
// control lives on Settings > Admin (settingsAdminPageHtml in
// packages/client/src/client-hud/client-hud-settings-panel.ts), and the
// settings panel only renders the page it is on, so the button and its status
// line exist only while Admin is the open sub-page. The panel's HTML is in the
// page even while the panel is closed, so clicking its nav buttons switches
// page without showing anything; this goes to Admin, reveals, then returns
// Settings to its hub page.
//
// Returns "on", "off" (the server refused or never confirmed it, or the Admin
// page never drew the button) or "unavailable" (no Admin entry within
// navWaitMs: not the fog admin, so shots show only what this account can see).
//
// Success is read from the card's status line, which follows the server's
// FOG_UPDATE (effectiveFogDisabled in client-hud-settings-panel.ts). The
// button label is no use: the click flips it before the server answers, and a
// throttled, busy or failed reveal never flips it back.
export const revealInPage = async (waitMs, navWaitMs = 15_000) => {
  const doc = globalThis.document;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const button = () => doc.querySelector("[data-map-reveal]");
  const revealed = () => doc.querySelector(".auth-map-reveal p")?.textContent?.includes("Map reveal is on") === true;
  const waitFor = async (check, ms) => {
    const deadline = Date.now() + ms;
    while (!check()) {
      if (Date.now() >= deadline) return false;
      await sleep(Math.min(250, ms));
    }
    return true;
  };
  let openedAdmin = false;
  try {
    if (!button()) {
      // On another sub-page: back to the hub, where the Admin entry is.
      doc.querySelector("[data-settings-back]")?.click();
      // The entry needs the server's canToggleFog and a ready auth session,
      // which can land after the map is up: give it a while before deciding
      // this is not the fog admin.
      const adminNav = () => doc.querySelector('[data-settings-nav="admin"]');
      if (!(await waitFor(() => Boolean(adminNav()), navWaitMs))) return "unavailable";
      adminNav().click();
      openedAdmin = true;
      // An admin whose Admin page never drew the button: a failed reveal, not a non-admin.
      if (!(await waitFor(() => Boolean(button()), 5_000))) return "off";
    }
    if (revealed()) return "on";
    if (!button().textContent?.includes("Reveal Full Map")) button().click(); // stale "Restore Fog": reset first
    button()?.click();
    return (await waitFor(revealed, waitMs)) ? "on" : "off";
  } finally {
    if (openedAdmin) doc.querySelector("[data-settings-back]")?.click();
  }
};
