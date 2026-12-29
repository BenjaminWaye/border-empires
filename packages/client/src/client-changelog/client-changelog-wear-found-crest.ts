import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WEAR_FOUND_CREST_ENTRY: ClientChangelogEntry = {
  createdAt: 1798580748271,
  introducedIn: "2026.12.29",
  title: "The World Engine crest can be worn",
  why: "Saving the World Engine crest did nothing and showed no message.",
  changes: [
    "The World Engine crest now saves.",
    "Wear on a crest you found opens the form with that crest already picked.",
    "If a change can't be saved, the form says so beside Save Changes, where you can see it.",
    "The guide card and Explore button no longer cover the form."
  ]
};
