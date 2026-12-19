import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const LOSS_RETURN_ENTRY: ClientChangelogEntry = {
  createdAt: 1797714852069,
  introducedIn: "2026.12.19",
  title: "A way back after losing your towns",
  why: "With no towns left the Towns screen said only \"No towns yet\", the fallen-empire card never said when, and a greyed-out town return never said why.",
  changes: [
    "With no towns, the Towns screen offers the cheapest neutral town you can take now, with the Expand To and Garrison it needs; tap it to open that town",
    "With no neutral town in reach it offers an Insurgent town you can attack now, with its win chance; with neither, ground to explore, and with no land left, Redeploy",
    "Your empire fell now says when, as well as who",
    "A town you can't return or ask back says why, above the list"
  ]
};
