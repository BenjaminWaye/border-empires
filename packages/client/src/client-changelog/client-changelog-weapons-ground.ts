import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WEAPONS_GROUND_ENTRY: ClientChangelogEntry = {
  createdAt: 1798753573778,
  introducedIn: "2026.12.31",
  title: "Weapons Factories by mountains, Hydroworks in towns",
  why: "Where a Weapons Factory stood made no difference, most buildings did not show what they give while you place them, and a Hydroworks was hard to site well.",
  changes: [
    "A Weapons Factory gives half more attack and defense on hills or beside a mountain.",
    "Each Weapons Factory touching it adds 15% more. This replaces the bonus for having several anywhere in the same town, so scattered ones give less than before.",
    "While you place a Weapons Factory, the attack or defense it would give hovers over every open plot, with the best in gold.",
    "Other town buildings show what they give over the plots too, such as manpower, people or slots.",
    "Hydroworks and Ministry Halls now go on a town's plots, one of each per town. Ones already standing elsewhere stay and keep working.",
    "A Hydroworks reaches 20 tiles instead of 10. While you place one, the Hydrogardens it would reach light up and each plot shows the food it would give."
  ]
};
