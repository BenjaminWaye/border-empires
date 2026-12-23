import type { ClientChangelogEntry } from "./client-changelog-data.js";

// No price or shop link here: the changelog is shown in the apps too (docs/gdd.md §8).
export const WAYSTATION_LOOKS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797880525581,
  introducedIn: "2026.12.21",
  title: "Looks of the aether age, found in waystations",
  why: "Opening a waystation should sometimes turn up something to keep, and the crests needed devices from an age of energy lances and warp drives.",
  changes: [
    "Six new crests: the World Engine, an Aether lance, a Starship, a Comet, a Reactor core and a Nova.",
    "Two new muster standards, the Aether circuit and the Warp chevron, and two new looks for your ancillaries, Void plate and Chrome vanguard.",
    "Sometimes, when you open a waystation, you also find one of these looks and keep it for good. You still get the waystation's own reward. The first waystation you open always holds one, and you can find at most two each Sector Contest.",
    "Wear a found look from Settings. As a guest, save your empire to keep what you find."
  ]
};
