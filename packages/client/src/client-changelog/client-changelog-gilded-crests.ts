import type { ClientChangelogEntry } from "./client-changelog-data.js";

// No price or shop link here: the changelog is shown in the apps too (docs/gdd.md §8).
export const GILDED_CRESTS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797406777967,
  introducedIn: "2026.12.16",
  title: "Your crest blazes over ground you take, and a clean crest on every flag",
  why: "Taking a tile deserved a moment the rival sees, and some crests showed a speckle of other crests' edges on their muster flags.",
  // Rewritten before release (PR #3332 review): this entry first announced gold
  // relic crests, which the aether-age insignia (CREST_INSIGNIA_ENTRY) replaced
  // in the same release, so players never saw them.
  changes: [
    "When a House wearing a Prism crest takes a tile, its crest rises over that ground in a burst of its colour, so the rival who lost it sees whose it now is.",
    "Fixed: Airship, Compass, Phoenix and Eclipse showed a grainy speckle on 3D muster flags.",
    "With reduced motion turned on in your device settings, the burst stays still."
  ]
};
