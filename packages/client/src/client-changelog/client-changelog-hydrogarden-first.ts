import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const HYDROGARDEN_FIRST_ENTRY: ClientChangelogEntry = {
  createdAt: 1798563479992,
  introducedIn: "2026.12.29",
  title: "FOOD warnings offer the cheaper fix",
  why: "They said Farm Plots even when your own grain could take a Hydrogarden, which costs less and gives more.",
  changes: [
    "Short of FOOD, a Hydrogarden on grain you already garrison comes before Farm Plots, once you have Hyperfeed Seedstock.",
    "Hydrogardens going up count toward the shortage, so you aren't asked to pay twice.",
    "The Manifest tree reopens at the item you were reading, not at its top left."
  ]
};
