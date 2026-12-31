import { WAYSTATION_MANPOWER_GRANT, WAYSTATION_POP_BURST, WAYSTATION_VISION_REVEAL_TTL_MS, type WaystationGoldTier, type WaystationGrantedEffect } from "@border-empires/shared";

import { enqueueFullscreenCard } from "../client-fullscreen-card-queue/client-fullscreen-card-queue.js";
import { resourceIconHtml } from "../client-resource-icons/client-resource-icons.js";
import { WEAR_ID, addCosmeticToCard, takeCosmeticFoundForCard, waystationCardWontShow } from "./client-waystation-cosmetic-found.js";
import { rewardHtml, toggleReward, unreadMedal, type WaystationReward } from "./client-waystation-reward-html.js";
import "./client-waystation-activation.css";

export type { WaystationGrantedEffect };

export type WaystationActivationInfo = {
  x: number;
  y: number;
  grantedEffect: WaystationGrantedEffect;
  /** VISION only: the (x, y) actually revealed -- a nearby town, or the waystation's own tile as a fallback. */
  revealedAtX?: number;
  revealedAtY?: number;
  /** VISION only: true when revealedAtX/Y point at a town rather than the waystation's own tile (enables the "Jump to location" button and the town-specific copy). */
  revealedTown: boolean;
  /** TECH only: display name of the granted tech, looked up from the client's tech catalog. Absent tech id or absent name both suppress the popup entirely (see showWaystationActivationOverlay). */
  grantedTechName?: string;
  /** TECH only: id of the granted tech, so its details can open that tech's panel via onViewTech. */
  grantedTechId?: string;
  /** TECH only: the art of the first building it unlocks; without one the Manifest icon stands in. */
  grantedTechArt?: string;
  /** Resource found on the tile, or the type of slot granted by a legacy reward. */
  grantedResource?: "FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE";
  /** POPULATION only: the name of the town that received the burst. Absent if the town had no name set, or (rarely) if the server's DB predates this field -- falls back to generic "your nearest town" copy. */
  grantedTownName?: string;
  /** POPULATION only: the (x, y) of the town that received the burst, enabling the "Go there" button. */
  grantedTownX?: number;
  grantedTownY?: number;
  /** GOLD only: gold added to the treasury and its flat tier (drives the narrative's tone). Also what a TECH roll becomes once every tier-1 tech is owned. */
  grantedGold?: number;
  grantedGoldTier?: WaystationGoldTier;
  /** MANPOWER only: manpower added -- allowed to exceed the manpower cap. */
  grantedManpower?: number;
  onJumpToLocation: () => void;
  /** TECH only: opens the tech detail panel for grantedTechId from its details. Omit to leave that button out. */
  onViewTech?: (techId: string) => void;
  /** Whether a dialog a popup must not cover is up (client-waystation-activation-gate.ts): a returning card waits for it. */
  popupBlocked?: () => boolean;
};

const RESOURCE_LABEL: Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", string> = {
  FOOD: "Food",
  TITANIUM: "Titanium",
  CRYSTAL: "Crystal",
  UMBRITE: "Umbrite"
};

/** One short line under the reward's name, once pressed. Undefined for the same no-op cases modifierForEffect has. */
const lineForEffect = (info: WaystationActivationInfo): string | undefined => {
  if (info.grantedEffect === "VISION") {
    const minutes = Math.round(WAYSTATION_VISION_REVEAL_TTL_MS / 60_000);
    return `In sight for ${minutes} min, then it stays on your map.`;
  }
  if (info.grantedEffect === "POPULATION") return info.grantedTownName ? `Moved to ${info.grantedTownName}.` : "Moved to your nearest town.";
  if (info.grantedEffect === "TECH") return info.grantedTechName ? "Commissioned at no cost." : undefined;
  if (info.grantedEffect === "RESOURCE_TILE") return info.grantedResource ? "Where the waystation stood." : undefined;
  if (info.grantedEffect === "RESOURCE_SLOT") return info.grantedResource ? "Added to your supply." : undefined;
  if (info.grantedEffect === "GOLD") return info.grantedGold ? "Added to your treasury." : undefined;
  if (info.grantedEffect === "MANPOWER") return "Can go over your cap.";
  return undefined;
};

/**
 * The reward's name, once pressed. Undefined when the effect has nothing worth showing -- a TECH grant that resolved
 * to nothing (every tier-1 tech already owned) is a silent no-op, matching the server's "consume, grant nothing".
 */
const modifierForEffect = (info: WaystationActivationInfo): string | undefined => {
  if (info.grantedEffect === "VISION") return info.revealedTown ? "A town, spotted" : "The land around, charted";
  if (info.grantedEffect === "POPULATION") {
    return `+${WAYSTATION_POP_BURST.toLocaleString()} Population`;
  }
  if (info.grantedEffect === "TECH") {
    return info.grantedTechName || undefined;
  }
  if (info.grantedEffect === "RESOURCE_TILE") {
    return info.grantedResource ? `${RESOURCE_LABEL[info.grantedResource]} site` : undefined;
  }
  if (info.grantedEffect === "RESOURCE_SLOT") {
    return info.grantedResource ? `+1 ${RESOURCE_LABEL[info.grantedResource]} slot` : undefined;
  }
  if (info.grantedEffect === "GOLD") {
    return info.grantedGold ? `+${info.grantedGold.toLocaleString()} Coin` : undefined;
  }
  if (info.grantedEffect === "MANPOWER") {
    return `+${(info.grantedManpower ?? WAYSTATION_MANPOWER_GRANT).toLocaleString()} Manpower`;
  }
  return undefined;
};

const simpleIcon = (name: string): string => `<img src="/icons/simple/${name}.svg" alt="" draggable="false" decoding="async">`;

const artForEffect = (info: WaystationActivationInfo): string => {
  if (info.grantedEffect === "GOLD") return resourceIconHtml("GOLD", "large");
  if (info.grantedResource) return resourceIconHtml(info.grantedResource, "large");
  if (info.grantedEffect === "MANPOWER") return simpleIcon("military");
  if (info.grantedEffect === "POPULATION") return simpleIcon("towns");
  if (info.grantedEffect === "TECH") return info.grantedTechArt ?? simpleIcon("manifest");
  return simpleIcon("lens");
};

const amountForEffect = (info: WaystationActivationInfo): string | undefined => {
  if (info.grantedEffect === "GOLD") return `+${(info.grantedGold ?? 0).toLocaleString()}`;
  if (info.grantedEffect === "MANPOWER") return `+${(info.grantedManpower ?? WAYSTATION_MANPOWER_GRANT).toLocaleString()}`;
  if (info.grantedEffect === "POPULATION") return `+${WAYSTATION_POP_BURST.toLocaleString()}`;
  return info.grantedEffect === "RESOURCE_SLOT" ? "+1" : undefined;
};

/** Undefined for the TECH no-op: nothing was granted, so no card. */
const rewardFor = (info: WaystationActivationInfo): WaystationReward | undefined => {
  const name = modifierForEffect(info);
  const line = lineForEffect(info);
  if (!name || !line) return undefined;
  const jump = jumpButtonLabel(info);
  const viewTech = info.grantedEffect === "TECH" && info.grantedTechId && info.onViewTech;
  return {
    art: artForEffect(info),
    amount: amountForEffect(info),
    name,
    line,
    action: jump ? { id: "waystation-activation-jump", label: jump } : viewTech ? { id: "waystation-activation-view-tech", label: "Open" } : undefined
  };
};

/**
 * Queues the card behind any other full-screen card (town capture, survey): one card at a time.
 * A card with nothing to show is dropped here, before queueing, so it cannot replace a real
 * waystation card already waiting for its turn.
 */
export const showWaystationActivationOverlay = (info: WaystationActivationInfo): void => {
  if (!rewardFor(info)) {
    waystationCardWontShow(info.x, info.y); // a cosmetic found here still gets a map marker
    return; // TECH-no-op fallback: nothing was actually granted.
  }
  enqueueFullscreenCard({ key: "waystation-activation", show: (close) => mountWaystationActivationOverlay(info, close) });
};

/** A tap meant for the map as the card came up doesn't close it. */
export const WAYSTATION_CARD_TAP_GUARD_MS = 600;
/** "Go there" shows the map: a card with something unread comes back after a look at it. */
export const WAYSTATION_CARD_LOOK_MS = 4_000;
const RETURN_RECHECK_MS = 400;

const mountWaystationActivationOverlay = (info: WaystationActivationInfo, close: () => void): HTMLElement | undefined => {
  const reward = rewardFor(info);
  if (!reward) return undefined;

  document.getElementById("waystation-activation-overlay")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "waystation-activation-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Waystation reward");
  overlay.setAttribute("data-waystation-tile", `${info.x},${info.y}`); // a COSMETIC_FOUND for this tile adds its picture here
  overlay.innerHTML = `
    <div id="waystation-activation-backdrop"></div>
    <div id="waystation-activation-modal"><div class="wsr-rewards">${rewardHtml(reward)}</div></div>
    <button id="waystation-activation-close" type="button" aria-label="Close">&#10005;</button>`;
  const found = takeCosmeticFoundForCard(info.x, info.y);
  if (found) addCosmeticToCard(overlay, found);
  document.body.appendChild(overlay);
  overlay.style.display = "grid";

  let mountedAt = Date.now();
  let release = close;
  const dismiss = (): void => {
    if (!overlay.isConnected) return;
    overlay.remove();
    release();
  };
  // An action on one reward took the player away with the other unread: the same card comes back, open on that one,
  // once the screen it opened is closed (the queue's hold).
  const comeBack = (): void => {
    if (info.popupBlocked?.()) {
      setTimeout(comeBack, RETURN_RECHECK_MS);
      return;
    }
    enqueueFullscreenCard({ key: `waystation-return:${info.x},${info.y}`, show: (closeAgain) => {
      const unread = unreadMedal(overlay);
      if (!unread) return undefined;
      release = closeAgain;
      mountedAt = Date.now();
      document.body.appendChild(overlay);
      toggleReward(unread);
      return overlay;
    } });
  };
  // One listener: a cosmetic's picture can join the card after it opened.
  overlay.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const medal = event.target.closest(".wsr-medal");
    if (medal) return toggleReward(medal);
    const action = event.target.closest(".wsr-action");
    // Wear leaves the card up: "Go there" was lost with it (fast playtest run 12, pt-explorer).
    if (action?.id === WEAR_ID) return;
    if (action) {
      if (action.id === "waystation-activation-jump") info.onJumpToLocation();
      else if (action.id === "waystation-activation-view-tech" && info.grantedTechId) info.onViewTech?.(info.grantedTechId);
      const unread = unreadMedal(overlay);
      dismiss();
      if (unread && action.id === "waystation-activation-jump") setTimeout(comeBack, WAYSTATION_CARD_LOOK_MS);
      else if (unread) comeBack();
      return;
    }
    if (event.target.closest("#waystation-activation-close")) return dismiss();
    if (!event.target.closest(".wsr-about") && Date.now() - mountedAt >= WAYSTATION_CARD_TAP_GUARD_MS) dismiss();
  });
  return overlay;
};

/**
 * The "Jump to X" button's label and whether to show it at all -- VISION
 * jumps to the revealed town (never the fallback reveal-around-self case,
 * which has nowhere new to jump to), POPULATION jumps to the town that got
 * the burst (only once its coordinates are known -- see grantedTownX/Y).
 */
const jumpButtonLabel = (info: WaystationActivationInfo): string | undefined => {
  if (info.grantedEffect === "VISION" && info.revealedTown) return "Go there";
  if (info.grantedEffect === "POPULATION" && typeof info.grantedTownX === "number" && typeof info.grantedTownY === "number") return "Go there";
  return undefined;
};
