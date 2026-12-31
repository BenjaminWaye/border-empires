import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BUILDING_GROUND_ENTRY: ClientChangelogEntry = {
  createdAt: 1798731189025,
  introducedIn: "2026.12.31",
  title: "Where you build now matters",
  why: "Every plot around a town was worth the same, so one town was much like another.",
  changes: [
    "You can still build anything on any plot, but some places give more. A Manufactory gives half more on hills, in desert, beside a mountain or by titanium, umbrite or crystal.",
    "A Farm Plot gives half a food more on grass or in forest. Halves add up across your empire.",
    "A Trade Nexus earns 3 coin a day beside water.",
    "Manufactories side by side give more, and so do Farm Plots. A Trade Nexus earns more beside Manufactories.",
    "While you place one of these, the coin or food it would give hovers over every open plot, with the best in gold.",
    "Buildings that already stand get the same bonuses.",
    "Once you have Augury Office, its Manifest card takes you straight to the Aether Tower that can use Survey Sweep.",
    "With the Starter Resonance Cell, the first Aether Tower no longer says it needs a crystal slot.",
    "When a town's biota needs more than one Manifest, its button now starts with the step, such as 1 of 2."
  ]
};
