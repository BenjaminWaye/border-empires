// "Show charge cards on the map" (Settings > Gameplay). Once a House has opened
// its charges, the cards stay docked at the left edge of the map with a held
// count (client-house-charges-bubble.ts). A player on a phone found the map too
// crowded and had no way to put them away (Android playtest 2026-12-07), so they
// can be hidden here. Hiding only takes away the docked cards: a new deal still
// announces itself until it is opened, and the charges stay one tap away in the
// player's profile (Manage charges). Kept per device in localStorage, like the
// renderer choice; the toggle is bound by a delegated listener so client-hud.ts
// needs no new binding.
import { settingsToggleRowHtml } from "../client-hud/client-settings-controls.js";

const HIDDEN_KEY = "be.houseCharges.dockHidden";
const TOGGLE_ATTR = "data-settings-house-charges-dock";

let hiddenCache: boolean | undefined;

/** Whether the player put the docked charge cards away. Read from storage once, then kept in memory (the HUD frame runs every 250 ms). */
export const houseChargesDockHidden = (): boolean => {
  if (hiddenCache === undefined) {
    try {
      hiddenCache = window.localStorage.getItem(HIDDEN_KEY) === "1";
    } catch {
      hiddenCache = false;
    }
  }
  return hiddenCache;
};

export const setHouseChargesDockHidden = (hidden: boolean): void => {
  hiddenCache = hidden;
  try {
    if (hidden) window.localStorage.setItem(HIDDEN_KEY, "1");
    else window.localStorage.removeItem(HIDDEN_KEY);
  } catch {
    // Storage blocked: the choice holds for this session.
  }
};

/** Test-only: forgets the in-memory choice, as a reload does. */
export const resetHouseChargesDockSettingForTests = (): void => {
  hiddenCache = undefined;
};

let listening = false;

const listen = (): void => {
  if (listening || typeof document === "undefined") return;
  listening = true;
  document.addEventListener("change", (event) => {
    const input = event.target;
    if (input instanceof HTMLInputElement && input.hasAttribute(TOGGLE_ATTR)) setHouseChargesDockHidden(!input.checked);
  });
};

export const houseChargesDockSettingHtml = (): string => {
  listen();
  return settingsToggleRowHtml({
    attrs: TOGGLE_ATTR,
    checked: !houseChargesDockHidden(),
    title: "Show charge cards on the map",
    hint: "The House Charge cards at the edge of the map. When hidden, open your charges from your profile (tap your crest)."
  });
};
