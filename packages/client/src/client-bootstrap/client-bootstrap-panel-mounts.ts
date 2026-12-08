// Small top-level panels that self-mount as siblings of #hud, keyed only off
// auth/state, extracted out of client-bootstrap.ts (already at the file-line
// cap) so wiring a new one doesn't grow that file. Each mounter owns its own
// gating (e.g. mountGalaxyView/mountSpaceView no-op for accounts with no
// galaxy planets) — this just calls all of them.
import { Capacitor } from "@capacitor/core";
import type { Auth } from "firebase/auth";
import { createHostingApi } from "../client-hosted-sectors/client-hosted-sectors-api.js";
import { hostedSectorsEnabled, safeSessionStorage } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { mountHostedSectorsPanel } from "../client-hosted-sectors/client-hosted-sectors-panel.js";
import { createShopApi } from "../client-cosmetic-shop/client-cosmetic-shop-api.js";
import { mountCosmeticShopPanel, webShopEnabled } from "../client-cosmetic-shop/client-cosmetic-shop-panel.js";
import { mountSectorMapOverlay } from "../client-sector-map/client-sector-map-overlay.js";
import { canFundSectors, loadSectorList, registerOpenSectorListSource } from "../client-sector-list/client-sector-list-loader.js";
import { fetchOpenSectorListing } from "../client-sector-list/client-open-sector-listing.js";
import { fetchGalaxyStars, registerGalaxyStarsSource } from "../client-sector-map/client-sector-map-stars.js";
import { mountOpenSectorEntry } from "../client-sector-list/client-open-sector-entry.js";
import { rallyApiOrigin } from "../client-rally-links/client-rally-links.js";
import { takePageLandIntent } from "../client-sector-land-intent/client-sector-land-intent.js";
import { mountRallyInvitePanel, mountRallyNewPanel } from "../client-rally-links/client-rally-links.js";
import { mountGalaxyView } from "../client-galaxy-view/client-galaxy-view.js";
import { mountSpaceView } from "../client-space-view/client-space-view.js";
import type { ClientState } from "../client-state/client-state.js";

export const mountBootstrapSidePanels = (deps: { state: ClientState; firebaseAuth: Auth | undefined; wsUrl: string }): void => {
  const { state, firebaseAuth, wsUrl } = deps;
  [mountRallyNewPanel, mountRallyInvitePanel].forEach((mount) => mount(firebaseAuth ? { firebaseAuth, wsUrl } : { wsUrl }));
  // The galaxy overlay's own launcher hides itself for accounts that own a
  // Planet, and Space View no longer opens it, so for them christening is not reachable from the UI (see client-galaxy-view.ts).
  mountGalaxyView(firebaseAuth ? { firebaseAuth, wsUrl } : { wsUrl });
  mountSpaceView({ state, firebaseAuth, wsUrl });
  const pageHost = window.location.hostname.toLowerCase();
  if (webShopEnabled(Capacitor.isNativePlatform())) {
    // The Settings → Account page's Shop button, and the return from Stripe Checkout (client-cosmetic-shop-panel.ts).
    mountCosmeticShopPanel({
      api: createShopApi({ wsUrl, getIdToken: async () => firebaseAuth?.currentUser?.getIdToken() }),
      ownedCosmetics: () => state.ownedCosmetics,
      navigate: (url) => window.location.assign(url),
      pageIsLocal: pageHost === "localhost" || pageHost === "127.0.0.1",
      whenAuthReady: async () => { await firebaseAuth?.authStateReady(); }
    });
  }
  if (hostedSectorsEnabled(Capacitor.isNativePlatform())) {
    // Land here's note is this page load's only: take it off storage now (client-sector-land-intent.ts).
    takePageLandIntent(safeSessionStorage());
    const pageIsLocal = pageHost === "localhost" || pageHost === "127.0.0.1";
    const apiOrigin = rallyApiOrigin(wsUrl);
    // Open sectors on the galaxy map: the public listing, no sign-in needed, so guests see them too (docs/sector-map-plan.md §8).
    if (apiOrigin) registerOpenSectorListSource(() => fetchOpenSectorListing({ apiOrigin, pageIsLocal }));
    // The galaxy's stars, and which are taken: the grey ones on the map are where a new sector can be funded.
    if (apiOrigin) registerGalaxyStarsSource(() => fetchGalaxyStars({ apiOrigin }));
    let enterWithTicket: ((sectorId: string) => Promise<boolean>) | undefined;
    mountOpenSectorEntry({
      storage: safeSessionStorage(), pageIsLocal, navigate: (path) => window.location.assign(path),
      enterWithTicket: async (sectorId) => (enterWithTicket ? enterWithTicket(sectorId) : false)
    });
    const hostedPanel = mountHostedSectorsPanel({
      api: createHostingApi({ wsUrl, getIdToken: async () => firebaseAuth?.currentUser?.getIdToken() }),
      isSignedIn: () => Boolean(firebaseAuth?.currentUser),
      navigate: (path) => window.location.assign(path),
      storage: safeSessionStorage(),
      whenAuthReady: async () => { await firebaseAuth?.authStateReady(); },
      shareOrigin: window.location.origin,
      pageIsLocal
    });
    enterWithTicket = hostedPanel.enterOpenSector;
    // The Sector Map, opened by zooming out of Space View (Dukes only), with "My sectors" behind it (docs/sector-map-plan.md §6.1).
    mountSectorMapOverlay({ loadRows: () => loadSectorList({ wsUrl }), openHostedList: hostedPanel.openList, canFund: canFundSectors });
  }
};
