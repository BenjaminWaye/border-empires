import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const F15_R2_SWEEP_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Queued expansions say why they wait",
  why: "Queued expansions stood still for minutes with nothing on screen, Ahead said nothing was queued beside three queued expansions, and several screens contradicted each other.",
  changes: [
    "A queued expansion with no way to its target steps aside so the ones behind it run, and the tracker says why each one waits",
    "Ahead no longer says nothing is queued while expansions are, and calls manpower above capacity a reserve",
    "A Town captured card no longer appears for a town you have already garrisoned",
    "A House you have dealt with but not seen reads \"Land not on your map yet\", not \"Not discovered yet\"",
    "The folded guide's badge shows steps done, like its progress bar",
    "Long House names shrink to fit their Diplomacy card instead of breaking mid-word",
    "A refused colour's message clears once you pick another colour",
    "The sealed charges note waits while the guide card is open"
  ]
};
