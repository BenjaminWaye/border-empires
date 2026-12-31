// The guide card steps aside while an alert ("Action failed", "Insufficient coin", ...) is up. The alert
// lives inside #hud, which is position: fixed and so its own stacking context: no z-index inside it can
// lift the alert over a body-level layer like the guide card (z-index 23, 48 over a panel), so the card
// covered it ("Action failed" half hidden, playtest 2026-11-27). The card also came back the moment a
// dialog closed, right over an error just shown. It now stays hidden until the alert is gone. It no longer
// folds to its launcher afterwards: that made it vanish after every popup (first-15 r4, pt-newcomer).

import { settleFreshPopup } from "../client-fresh-popup/client-fresh-popup.js";

const ROOT_ID = "tutorial-guide-root";
export const GUIDE_ALERT_YIELD_CLASS = "tg-yield-alert";

/** True while the capture card shows an alert (client-capture-effects.ts sets data-state only for alerts, not progress). */
export const alertCardShowing = (doc: Document): boolean => {
  const card = doc.getElementById("capture-card");
  if (!card?.dataset.state) return false;
  return card.style.display !== "" && card.style.display !== "none";
};

/** A confirm sheet ("Ends outside your reach"): the card stood over it (playtest 2026-12-30). */
const confirmSheetOpen = (doc: Document): boolean => doc.querySelector(".break-pact-overlay") !== null;

/** Called every frame; a class toggle is cheap. `fight`: the player's own fight is on the map. Returns whether the card steps aside. */
export const syncGuideCardAlertYield = (doc: Document = document, fight = false): boolean => {
  const showing = alertCardShowing(doc) || confirmSheetOpen(doc) || fight;
  const root = doc.getElementById(ROOT_ID);
  if (root && !showing && root.classList.contains(GUIDE_ALERT_YIELD_CLASS)) settleFreshPopup(root);
  root?.classList.toggle(GUIDE_ALERT_YIELD_CLASS, showing);
  return showing;
};
