// The hosted-sectors panel's ways in (client-hosted-sectors-panel.ts): the
// buttons that open it, an invite link, and the way back from Stripe, which
// resumes what the player was doing (an invite, or hosting on the star they
// picked) or shows the list.
import { clearHostedSectorSession, hostedInviteCodeFromPath, isAllowedHostedSectorBoardUrl } from "./client-hosted-sector-session.js";
import { subscriptionReturnNotice, takePendingHost, takePendingInvite } from "./client-hosting-subscription.js";
import { hostedSectorFitsThisBuild, hostedSectorTitle } from "./client-hosted-sector-row.js";
import { createHostedSectorsPanel, type HostedSectorsPanelDeps } from "./client-hosted-sectors-panel.js";
import { registerHostedSectorListSource } from "../client-sector-list/client-sector-list-loader.js";

/**
 * Mounts the panel's two ways in: the settings card button and an invite link.
 * The sign-in is restored after page load, so an invite link waits for
 * `whenAuthReady` before deciding whether the player is signed in.
 */
export const mountHostedSectorsPanel = (deps: HostedSectorsPanelDeps & { whenAuthReady: () => Promise<void> }): { openList: () => void; enterOpenSector: (sectorId: string) => Promise<boolean> } => {
  const panel = createHostedSectorsPanel(deps);
  // The join card's sector list (client-sector-list/) lists these sectors and uses the buttons below.
  registerHostedSectorListSource(async () => {
    if (!deps.isSignedIn()) return [];
    const listed = await deps.api.listSectors();
    if (!listed.ok) return [];
    return listed.sectors.filter(hostedSectorFitsThisBuild).map((sector) => ({
      sectorId: sector.sectorId,
      state: sector.state,
      title: hostedSectorTitle(sector),
      ...(sector.boardUrl && isAllowedHostedSectorBoardUrl(sector.boardUrl, deps.pageIsLocal, sector.sectorId) ? { boardUrl: sector.boardUrl } : {}),
      ...(sector.board ? { board: sector.board } : {})
    }));
  });
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const opener = event.target.closest<HTMLElement>("[data-hosted-sectors-open]");
    if (opener) {
      if (opener.dataset.hostedSectorsOpen === "host") void panel.openHostForm(opener.dataset.sectorStar ? Number(opener.dataset.sectorStar) : undefined);
      else void panel.openList();
    }
    const enterId = event.target.closest<HTMLElement>("[data-hosted-sectors-enter]")?.dataset.hostedSectorsEnter;
    if (enterId) void panel.enter(enterId);
    if (event.target.closest("[data-hosted-sectors-leave]")) {
      clearHostedSectorSession(deps.storage);
      deps.navigate("/");
    }
  });
  const inviteCode = hostedInviteCodeFromPath(window.location.pathname);
  if (inviteCode) void deps.whenAuthReady().catch(() => undefined).then(() => panel.openInvite(inviteCode));
  // Back from subscribing: an invite that needed the subscription is accepted now.
  const returned = new URLSearchParams(window.location.search).get("hosted");
  // A picked star is resumed once, and only after subscribing: a cancelled checkout drops it too.
  const pendingHost = returned === "subscribed" || returned === "subscription-cancelled" ? takePendingHost(deps.storage) : undefined;
  const pendingInvite = returned === "subscribed" ? takePendingInvite(deps.storage) : undefined;
  if (pendingInvite) {
    window.history.replaceState(null, "", "/");
    void deps.whenAuthReady().catch(() => undefined).then(() => panel.openInvite(pendingInvite));
    return { openList: () => void panel.openList(), enterOpenSector: panel.enterOpenSector };
  }
  // Back from subscribing with hosting begun: the host form again, on the star that was picked.
  if (pendingHost && returned === "subscribed") {
    window.history.replaceState(null, "", "/");
    void deps.whenAuthReady().catch(() => undefined).then(() => panel.openHostForm(pendingHost.starIndex));
    return { openList: () => void panel.openList(), enterOpenSector: panel.enterOpenSector };
  }
  // Back from Stripe Checkout: show the list, where the new sector appears as it is prepared.
  const notice = checkoutReturnNotice(window.location.search) ?? subscriptionReturnNotice(returned);
  if (notice !== undefined) {
    window.history.replaceState(null, "", "/");
    void deps.whenAuthReady().catch(() => undefined).then(() => panel.openList(notice));
  }
  return { openList: () => void panel.openList(), enterOpenSector: panel.enterOpenSector };
};

/** The notice for a return from Stripe Checkout (`?hosted=paid|cancelled`), or undefined for any other page. */
export const checkoutReturnNotice = (search: string): string | undefined => {
  const returned = new URLSearchParams(search).get("hosted");
  if (returned === "paid") return "Thank you. Your sector is being prepared; it appears here when it is ready, and an email follows.";
  if (returned === "pledged") return "Thank you. Your share is held on your card; you are charged when the bar is full, and the sector starts at once.";
  if (returned === "cancelled") return "Payment was cancelled. Nothing was charged. Your order stays here for 30 minutes if you want to pay after all.";
  return undefined;
};
