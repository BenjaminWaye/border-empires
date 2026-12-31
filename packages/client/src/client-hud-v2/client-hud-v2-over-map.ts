// Cards of ours open over the map that are neither a HUD screen nor a sheet: the "I'm done" goodbye card and the
// deal screen. The scout drone's pill and report live on <body>, above everything in #hud, so they ask here before
// they draw. Kept apart from both sides: the goodbye card's module imports half the HUD.
type OverMapCard = "done" | "deal";

/** What each open card is: its element, or true for one that always reports its own closing. */
const open = new Map<OverMapCard, true | { readonly isConnected: boolean }>();

/**
 * Give the card's element when there is one. Leaving Diplomacy takes the deal screen off the page without closing
 * it, and a deal marked open for good hid the Explore pill and every drone report until a reload (fast playtest run 4).
 */
export const setOverMapCard = (card: OverMapCard, shown: boolean | { readonly isConnected: boolean }): void => {
  if (shown === false) open.delete(card);
  else open.set(card, shown);
};

export const overMapCardOpen = (): boolean => [...open.values()].some((shown) => shown === true || shown.isConnected);
