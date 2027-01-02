// The way from a rival's Diplomacy page to the army: it said "their armies are spent" and had no way to march on them
// (six-player playtest 2027-01-02, pt-warlord). Only the nearest rival has it: the Regiments page plans that march.
import { openHudTarget } from "../client-hud-v2/client-hud-v2-panel-links.js";
import { setMarchRival } from "../client-regiments/client-regiments-rival.js";
import { clientRegiments } from "../client-regiments/client-regiments-state.js";

export const renderMarchLink = (overlay: HTMLElement, targetPlayerId: string | undefined): void => {
  const rival = clientRegiments()?.nearestRival;
  const shown = overlay.querySelector<HTMLButtonElement>("[data-trade-march]");
  if (!rival || rival.overWater || !targetPlayerId || rival.playerId !== targetPlayerId) return shown?.remove();
  const text = `March on them · ${rival.tiles} tile${rival.tiles === 1 ? "" : "s"} ${rival.direction} ›`;
  if (shown) {
    if (shown.textContent !== text) shown.textContent = text;
    return;
  }
  const button = overlay.ownerDocument.createElement("button");
  button.type = "button";
  button.className = "diplomacy-trade-suggest";
  button.dataset.tradeMarch = "";
  button.textContent = text;
  button.addEventListener("click", () => {
    overlay.querySelector<HTMLButtonElement>("[data-trade-cancel]")?.click(); // closes the page it sits on
    setMarchRival(targetPlayerId);
    openHudTarget("regiments");
  });
  overlay.querySelector("[data-trade-war]")?.before(button);
};
