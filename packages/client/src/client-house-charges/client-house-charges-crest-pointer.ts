// Where the House Charge cards go once they are put away (owner 2026-12-07: "I want the charges to hide by
// themselves and tell the user with a hovering 'you can find your charges again here'"). The docked cards
// crowded a phone's map, so once a deal's charges have been opened (or the sealed note's x closed) they leave
// the map, and for a few seconds a note hovers over the crest, which opens the player's profile and its Manage
// charges (client-house-charges-profile.ts). It never takes a tap, so it cannot cover what it points at, and it
// is positioned from the crest's own box each frame so it follows the compact and desktop layouts alike.
import "../client-callout/client-callout.css";
import "./client-house-charges-bubble.css";

const POINTER_ID = "house-charges-crest-pointer";
/** The crest in the HUD v2 nav (client-hud-v2-nav.ts): it opens your own profile. */
const CREST_SELECTOR = ".hud-v2-crest";
const GAP_PX = 10;

export const HOUSE_CHARGES_CREST_POINTER_TEXT = "You can find your charges again here";

const crestBox = (): DOMRect | undefined => {
  const box = document.querySelector<HTMLElement>(CREST_SELECTOR)?.getBoundingClientRect();
  return box && (box.width > 0 || box.height > 0) ? box : undefined;
};

/** Whether there is a crest on screen to point at: the pointer's one showing waits for it, so it is not spent unseen. */
export const houseChargesCrestOnScreen = (): boolean => crestBox() !== undefined;

/** Removes the pointer, if it is up. */
export const hideHouseChargesCrestPointer = (): void => {
  document.getElementById(POINTER_ID)?.remove();
};

/**
 * Puts the hovering note over the crest (above it when the crest sits in the lower half of the screen, as on a
 * phone's bottom bar, otherwise below it). Without a crest on screen there is nothing to point at, so it hides.
 */
export const showHouseChargesCrestPointer = (): void => {
  const box = crestBox();
  if (!box) {
    hideHouseChargesCrestPointer();
    return;
  }
  let pointer = document.getElementById(POINTER_ID);
  if (!pointer) {
    pointer = document.createElement("div");
    pointer.id = POINTER_ID;
    pointer.setAttribute("role", "status");
    pointer.textContent = HOUSE_CHARGES_CREST_POINTER_TEXT;
    document.body.appendChild(pointer);
  }
  const above = box.top > window.innerHeight / 2;
  pointer.className = `hcb-crest-pointer sp-callout ${above ? "sp-callout-tail-down is-above" : "is-below"}`;
  const left = Math.max(8, box.left + box.width / 2 - 22);
  pointer.style.left = `${Math.round(left)}px`;
  pointer.style.top = above ? "" : `${Math.round(box.bottom + GAP_PX)}px`;
  pointer.style.bottom = above ? `${Math.round(window.innerHeight - box.top + GAP_PX)}px` : "";
};
