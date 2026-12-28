// Cards of ours open over the map that are neither a HUD screen nor a sheet: the "I'm done" goodbye card and the
// deal screen. The scout drone's pill and report live on <body>, above everything in #hud, so they ask here before
// they draw. Kept apart from both sides: the goodbye card's module imports half the HUD.
type OverMapCard = "done" | "deal";

const open = new Set<OverMapCard>();

export const setOverMapCard = (card: OverMapCard, shown: boolean): void => {
  if (shown) open.add(card);
  else open.delete(card);
};

export const overMapCardOpen = (): boolean => open.size > 0;
