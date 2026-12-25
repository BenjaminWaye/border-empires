import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const MANIFEST_COMMISSION_INSTANT_ENTRY: ClientChangelogEntry = {
  createdAt: 1798214688488,
  introducedIn: "2026.12.25",
  title: "Manifests commission at once, and Reveal Empire works again after one",
  why: "Commissioning a Manifest waited on the server for seconds, some requirements were hidden on phones, and every commission wrongly marked Reveal Empire as used up.",
  changes: [
    "A Manifest shows as commissioned the moment you order it. If the server refuses, it goes back to available",
    "A locked Manifest lists what it requires first, above what it unlocks",
    "Resonance Grid Module is now Tier 4, beside Stratospheric Dockyard Module, and no longer requires it",
    "Astral Dock Dossier and Counterphase Core Module now require both, so they take the same Manifests as before",
    "Fixed: Reveal Empire said \"Reveal capacity full\" after any commission, even with no empire revealed",
    "When you really are revealing an empire, the button now says so: you can reveal one at a time"
  ]
};
