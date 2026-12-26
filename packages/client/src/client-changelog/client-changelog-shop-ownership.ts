import type { ClientChangelogEntry } from "./client-changelog-data.js";

// No price or shop link here: the changelog is shown in the apps too (docs/gdd.md §8).
export const SHOP_OWNERSHIP_ENTRY: ClientChangelogEntry = {
  createdAt: 1798064912296,
  introducedIn: "2026.12.23",
  title: "The Court counts the looks you have found",
  why: "A look found in a waystation could still be bought again, and a set cost the same whether you had found none of its pieces or two.",
  changes: [
    "A look you already own, however you got it, can no longer be bought a second time.",
    "Found some pieces of a set already? The Court offers to complete the set, and you pay only for the pieces you are missing. You still receive every piece.",
    "If the Court cannot check what you own, it asks you to try again in a moment instead of starting a payment."
  ]
};
