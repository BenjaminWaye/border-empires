// Small top-level panels that self-mount as siblings of #hud, keyed only off
// auth/state, extracted out of client-bootstrap.ts (already at the file-line
// cap) so wiring a new one doesn't grow that file. Each mounter owns its own
// gating (e.g. mountGalaxyView/mountSpaceView no-op for accounts with no
// galaxy planets) — this just calls all of them.
import { Capacitor } from "@capacitor/core";
import { onAuthStateChanged, type Auth } from "firebase/auth";
import { createHostingApi } from "../client-hosted-sectors/client-hosted-sectors-api.js";
import { hostedSectorsEnabled, safeSessionStorage, signedInWithAccount } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { mountHostedSectorsPanel } from "../client-hosted-sectors/client-hosted-sectors-mount.js";
import { createShopApi } from "../client-cosmetic-shop/client-cosmetic-shop-api.js";
import { mountCosmeticShopPanel, webShopEnabled } from "../client-cosmetic-shop/client-cosmetic-shop-panel.js";
import { setProfileEditOpen } from "../client-hud/client-hud-profile-edit-overlay.js";
import { mountSectorMapOverlay } from "../client-sector-map/client-sector-map-overlay.js";
import { mountSectorMapLauncher } from "../client-sector-map/client-sector-map-launcher.js";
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

export const mountBootstrapSidePanels = (deps: { state: ClientState; firebaseAuth: Auth | undefined; wsUrl: string; renderHud: () => void }): void => {
  const { state, firebaseAuth, wsUrl, renderHud } = deps;
  [mountRallyNewPanel, mountRallyInvitePanel].forEach((mount) => mount(firebaseAuth ? { firebaseAuth, wsUrl } : { wsUrl }));
  // The galaxy overlay's own launcher hides itself for accounts that own a
  // Planet, and Space View no longer opens it, so for them christening is not reachable from the UI (see client-galaxy-view.ts).
  mountGalaxyView(firebaseAuth ? { firebaseAuth, wsUrl } : { wsUrl });
  mountSpaceView({ state, firebaseAuth, wsUrl });
  const pageHost = window.location.hostname.toLowerCase();
  if (webShopEnabled(Capacitor.isNativePlatform())) {
    // Opened from your empire's profile and the contest roster, and on the return from Stripe Checkout (client-cosmetic-shop-panel.ts).
    mountCosmeticShopPanel({
      api: createShopApi({ wsUrl, getIdToken: async () => firebaseAuth?.currentUser?.getIdToken() }),
      ownedCosmetics: () => state.ownedCosmetics,
      houseName: () => state.meName,
      houseColor: () => state.playerColors.get(state.me) ?? "#4fb3ff",
      // Loaded on first use, so the shop pulls in the 3D models only when opened.
      mountLivePreview: (kind, slot, color) => {
        let live: { dispose: () => void } | undefined;
        let gone = false;
        const load = import("../client-cosmetic-shop/client-cosmetic-shop-preview-loader.js").then((m) => m.loadShopPreview(kind));
        // A failed chunk load (a stale tab after a deploy) keeps the still picture.
        load
          .then((mountPreview) => {
            if (!gone) live = mountPreview(slot, color);
          })
          .catch(() => undefined);
        return { dispose: () => { gone = true; live?.dispose(); } };
      },
      openLooks: () => {
        state.activePanel = "settings";
        state.settingsSubPage = "account";
        renderHud();
      },
      // A crest is worn from the Edit Name, Colour & Crest dialog (client-hud-v2-profile-crest.ts).
      openCrest: () => {
        setProfileEditOpen(true);
        renderHud();
      },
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
    const hostingApi = createHostingApi({ wsUrl, getIdToken: async () => firebaseAuth?.currentUser?.getIdToken() });
    const whenAuthReady = async (): Promise<void> => { await firebaseAuth?.authStateReady(); };
    let enterWithTicket: ((sectorId: string) => Promise<boolean>) | undefined;
    mountOpenSectorEntry({
      storage: safeSessionStorage(), pageIsLocal, navigate: (path) => window.location.assign(path),
      enterWithTicket: async (sectorId) => (enterWithTicket ? enterWithTicket(sectorId) : false)
    });
    const hostedPanel = mountHostedSectorsPanel({
      api: hostingApi,
      isSignedIn: () => signedInWithAccount(firebaseAuth?.currentUser),
      navigate: (path) => window.location.assign(path),
      storage: safeSessionStorage(),
      whenAuthReady,
      shareOrigin: window.location.origin,
      pageIsLocal
    });
    enterWithTicket = hostedPanel.enterOpenSector;
    // The Sector Map, opened by zooming out of Space View (Dukes only), with "My sectors" behind it (docs/sector-map-plan.md §6.1).
    mountSectorMapOverlay({ loadRows: () => loadSectorList({ wsUrl }), openHostedList: hostedPanel.openList, canFund: canFundSectors });
    // Without a Planet, the galaxy button opens it once the player is in a hosted sector too (owner, 2026-12-08).
    const sectorMapLauncher = mountSectorMapLauncher({
      whenAuthReady,
      hostedSectorStates: async () => {
        if (!signedInWithAccount(firebaseAuth?.currentUser)) return [];
        const listed = await hostingApi.listSectors();
        return listed.ok ? listed.sectors.map((sector) => sector.state) : [];
      }
    });
    if (firebaseAuth) onAuthStateChanged(firebaseAuth, () => void sectorMapLauncher.refresh());
  }
};
