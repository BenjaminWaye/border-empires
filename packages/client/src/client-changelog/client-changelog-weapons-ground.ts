import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WEAPONS_GROUND_ENTRY: ClientChangelogEntry = {
  createdAt: 1798753573778,
  introducedIn: "2026.12.31",
  title: "Weapons Factories: build them by mountains, side by side",
  why: "Where a Weapons Factory stood made no difference, and most buildings did not show what they give while you place them.",
  changes: [
    "A Weapons Factory gives half more attack and defense on hills or beside a mountain.",
    "Each Weapons Factory touching it adds 15% more. This replaces the bonus for having several anywhere in the same town, so scattered ones give less than before.",
    "While you place a Weapons Factory, the attack or defense it would give hovers over every open plot, with the best in gold.",
    "Other town buildings show what they give over the plots too, such as manpower, people or slots."
  ]
};
