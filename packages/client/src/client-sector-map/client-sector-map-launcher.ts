// The galaxy button (owner, 2026-12-08): a player without a Planet has no Space View to zoom out of, so once
// they are in a running hosted sector as well as the public one, this button opens the Sector Map to switch
// between them. Dukes keep Space View's launcher instead (client-sector-map-entry.ts); the stylesheet hides
// this button whenever that one is on the page, whichever mounts first.
import "./client-sector-map-launcher.css";
import type { HostedSectorState } from "../client-hosted-sectors/client-hosted-sectors-api.js";
import { openSectorMap } from "./client-sector-map-entry.js";

export type SectorMapLauncherDeps = {
  whenAuthReady: () => Promise<void>;
  /** The states of the hosted sectors this account is in (host or member); empty when signed out. */
  hostedSectorStates: () => Promise<readonly HostedSectorState[]>;
};

/** Shown while the player is in a running hosted sector and has no Space View launcher. */
export const sectorMapLauncherShown = (states: readonly HostedSectorState[], hasSpaceView: boolean): boolean =>
  !hasSpaceView && states.includes("open");

export const mountSectorMapLauncher = (deps: SectorMapLauncherDeps): { refresh: () => Promise<void> } => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sector-map-launcher";
  button.dataset.sectorMapLauncher = "";
  button.title = "Sectors";
  button.setAttribute("aria-label", "Open the Sector Map");
  button.textContent = "✧";
  button.hidden = true;
  button.addEventListener("click", () => {
    openSectorMap();
  });
  // Inside #hud like Space View's launcher, so the login screen and other #hud overlays stay above it.
  (document.getElementById("hud") ?? document.body).appendChild(button);
  // Refreshes overlap (auth changes, focus): only the latest one's answer counts, so a list read while
  // signed in cannot show the button again after signing out.
  let refreshSeq = 0;
  const refresh = async (): Promise<void> => {
    const seq = ++refreshSeq;
    const states = await deps.hostedSectorStates().catch(() => [] as const);
    if (seq !== refreshSeq) return;
    button.hidden = !sectorMapLauncherShown(states, Boolean(document.querySelector("[data-space-view-launcher]")));
  };
  void deps.whenAuthReady().then(refresh);
  // Joining through an invite happens in another tab or page: look again when the player comes back.
  window.addEventListener("focus", () => void refresh());
  return { refresh };
};
