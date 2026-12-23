import type { ClientChangelogEntry } from "./client-changelog-data.js";

// No price or shop link here: the changelog is shown in the apps too (docs/gdd.md §8).
export const VOID_LEGION_SOLDIER_ENTRY: ClientChangelogEntry = {
  createdAt: 1798039141302,
  introducedIn: "2026.12.23",
  title: "Void plate ancillaries are now Void Legion troopers",
  why: "The Void plate look was the standard soldier recoloured, and it was hard to tell apart in battle.",
  changes: [
    "Ancillaries wearing Void plate now look like Void Legion troopers: matte black armour edged in polished trim, with recessed panel lines and a few thin aether-cyan lights. They wear a helmet with a glowing visor slit, sloped shoulder plates, armoured gauntlets and a backpack emitter.",
    "Their armour bends with the body as they run and kneel, instead of cutting into it.",
    "They carry an energy rifle with glowing coils and hold it with both hands.",
    "Your House colour shows on their chest, shoulders, forearms and thighs, so you can tell sides apart in battle. If your House runs a Titanium Weapons Factory, they still wear heavy armour with titanium edging."
  ]
};
