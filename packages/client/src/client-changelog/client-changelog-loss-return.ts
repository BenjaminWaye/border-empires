import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const LOSS_RETURN_ENTRY: ClientChangelogEntry = {
  createdAt: 1797714852069,
  introducedIn: "2026.12.19",
  title: "A way back after losing your towns",
  why: "With no towns left the Towns screen said only \"No towns yet\", the fallen-empire card never said when, and a greyed-out town return never said why.",
  changes: [
    "With no towns, the Towns screen offers the cheapest town you can take now (neutral, or held by the Insurgents) with its cost; tap it to open that town",
    "With none in sight it points you at ground to explore, and with no land left at Redeploy",
    "Your empire fell now says when, as well as who",
    "A town you can't ask back says why under the list"
  ]
};
