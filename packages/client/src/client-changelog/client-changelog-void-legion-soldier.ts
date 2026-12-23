import type { ClientChangelogEntry } from "./client-changelog-data.js";

// No price or shop link here: the changelog is shown in the apps too (docs/gdd.md §8).
export const VOID_LEGION_SOLDIER_ENTRY: ClientChangelogEntry = {
  createdAt: 1798039141302,
  introducedIn: "2026.12.23",
  title: "Void plate ancillaries are now Void Legion troopers",
  why: "The Void plate look was the standard soldier recoloured, and it was hard to tell apart in battle.",
  changes: [
    "Ancillaries wearing Void plate now look like Void Legion troopers: matte black armour with glowing aether-cyan lights, an angular helmet with a glowing visor slit, finned shoulder plates and a backpack emitter.",
    "They carry an energy rifle with glowing coils.",
    "Your House colour still shows on their shoulders, chest and thighs. If your House runs a Titanium Weapons Factory, they still wear heavy armour with bare titanium edging."
  ]
};
