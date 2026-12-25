import type { ClientChangelogEntry } from "./client-changelog-data.js";

// No price or shop link here: the changelog is shown in the apps too (docs/gdd.md §8).
export const VOID_LEGION_SET_ENTRY: ClientChangelogEntry = {
  createdAt: 1798039399580,
  introducedIn: "2026.12.23",
  title: "The Void Legion: a look for your whole House",
  why: "Looks could change a flag or a squad, but a House's towns and forts always looked like everyone else's. A set changes all of them together, so rivals know your House at a glance.",
  changes: [
    "The Void Legion set dresses your towns, forts, harbours, muster standard and ancillaries in matte black armour and dark gunmetal, seamed with glowing aether-cyan light.",
    "Every fort tier keeps its shape and its own look inside the set, so a Palisade, a Fort, a Titanium Bastion and a Thunder Bastion are still easy to tell apart. Your House colour stays on your flag, your plinth and your soldiers.",
    "Each piece can also turn up when you open a waystation; find all three and the set is yours.",
    "A new Buildings choice in Settings, Account lets you show the set's buildings, standard and ancillaries separately.",
    "Looks only: nothing in the set changes how your House plays."
  ]
};
