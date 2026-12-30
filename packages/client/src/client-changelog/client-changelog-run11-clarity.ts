import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const RUN11_CLARITY_ENTRY: ClientChangelogEntry = {
  createdAt: 1798603657312,
  introducedIn: "2026.12.30",
  title: "Clearer answers, costs and beacon sites",
  why: "Players accepted a truce and were told they had offered one, and a big empire's beacons were suggested on the wrong side.",
  changes: [
    "Accepting a House's truce or oath says your answer was sent, never that you made an offer.",
    "Relay Beacon toward here starts on the side of your land nearest the place you picked.",
    "Your rank change sits at the top of the Chronicle, and shows for every House.",
    "Reloading the game no longer loses the report of what happened while you were away.",
    "Expand To says how many tiles away a place is when the way there costs more manpower than you can hold.",
    "Colonial Charter says how many FOOD slots it takes before you install it.",
    "The Chronicle warns when a town upgrade would leave the town Unruly.",
    "Skip guide asks before it ends the guide."
  ]
};
