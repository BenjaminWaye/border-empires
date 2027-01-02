import { screen, screenJustOpened, type HudV2Deps } from "./client-hud-v2-context.js";
import { MANIFEST_CARD_CLOSED } from "./client-hud-v2-manifest.js";

/**
 * Clicks on the Manifest screen: lane folds, node picks, building/ability info chips, the Reveal
 * chip's jump to the Resources lens, and Commission. Split out of client-hud-v2-screens.ts.
 */
/**
 * On very short screens the whole body scrolls and the picked item's card sits below the tree, so picking an item
 * would change nothing in view: bring the card up. Taller screens keep the tree and card side by side in view.
 */
export const revealPickedCard = (doc: Document = document): void => {
  const body = doc.getElementById("v2s-body");
  if (!body || body.scrollHeight <= body.clientHeight + 1 || getComputedStyle(body).overflowY !== "auto") return;
  doc.getElementById("v2m-detail")?.scrollIntoView({ block: "start" });
};

/**
 * Scrolls the tree to the item its card shows. Also on every opening: a phone shows about two items at a time, and the
 * tree came back at its top left while the card still showed one further right (fast playtest run 10, pt-techtree).
 */
export const revealManifestSelection = (doc: Document = document): void => {
  // With nothing picked yet the card shows its own default (manifestDetailHtml).
  const shown = screen.manifestSelectedId || doc.querySelector<HTMLElement>("[data-v2m-shown]")?.dataset.v2mShown;
  if (!shown) return;
  doc.getElementById("v2m-scroll")?.querySelectorAll<HTMLElement>("[data-v2-manifest-select]").forEach((node) => {
    if (node.dataset.v2ManifestSelect === shown) node.scrollIntoView?.({ block: "nearest", inline: "center" });
  });
};

export const manifestClick = (deps: HudV2Deps, target: Element, rerender: () => void, closeToMap: () => void): boolean => {
  const lane = target.closest<HTMLElement>("[data-v2-manifest-lane]");
  if (lane) {
    const id = lane.dataset.v2ManifestLane ?? "";
    if (screen.manifestClosedLanes.has(id)) screen.manifestClosedLanes.delete(id);
    else screen.manifestClosedLanes.add(id);
    rerender();
    return true;
  }
  const jump = target.closest<HTMLElement>("[data-v2-manifest-jump]")?.dataset.v2ManifestJump;
  if (jump) {
    if (screen.manifestClosedLanes.delete(jump)) rerender();
    document.querySelector(`[data-v2-manifest-lane="${jump}"]`)?.scrollIntoView({ block: "start", inline: "start" });
    return true;
  }
  if (target.closest("[data-v2-manifest-close]")) {
    screen.manifestSelectedId = MANIFEST_CARD_CLOSED;
    rerender();
    return true;
  }
  const pick = target.closest<HTMLElement>("[data-v2-manifest-select]");
  if (pick) {
    screen.manifestSelectedId = pick.dataset.v2ManifestSelect ?? "";
    rerender();
    revealPickedCard();
    return true;
  }
  // Building and ability chips open the same info card the old tech panel did (it draws above screens).
  const info = target.closest<HTMLElement>("[data-v2-info-structure], [data-v2-info-ability]");
  if (info) {
    deps.state.structureInfoKey = info.dataset.v2InfoStructure ?? "";
    deps.state.crystalAbilityInfoKey = info.dataset.v2InfoAbility ?? "";
    deps.renderHud();
    return true;
  }
  // A Manifest's Reveal chip: back to the map with the Resources lens on, where revealed deposits glow.
  if (target.closest("[data-v2-manifest-lens]")) {
    deps.state.showResourceOverlay = true;
    deps.state.showDiplomacyOverlay = false;
    closeToMap();
    deps.requestViewRefresh();
    return true;
  }
  const commission = target.closest<HTMLButtonElement>("[data-v2-manifest-commission]");
  if (commission && !commission.disabled) {
    // Nothing asks before the Coin is spent, so the second tap of a double tap that opened the screen must not buy
    // (fast playtest run 4, pt-techtree: "Open" and Commission sit in the same place).
    if (screenJustOpened()) return true;
    // Keep the card on this Manifest: with nothing picked it shows the first available one, which this no longer is.
    screen.manifestSelectedId = commission.dataset.v2ManifestCommission ?? "";
    deps.actionFlow.chooseTech(commission.dataset.v2ManifestCommission);
    return true;
  }
  return false;
};
