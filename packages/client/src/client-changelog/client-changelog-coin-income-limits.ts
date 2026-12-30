import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const COIN_INCOME_LIMITS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798446758544,
  introducedIn: "2026.12.28",
  title: "Coin grows more slowly in large empires",
  why: "Coin bonuses multiplied each other, so a few developed towns could pay for everything.",
  changes: [
    "A town's coin bonuses now add up instead of multiplying each other. A town with one bonus earns the same as before.",
    "Each Manufactory gives a flat 4 coin a day, down from 8.",
    "Your first 5 towns are free to run. Past that, every town costs 0.2 coin a day for each town over 5, up to 8 a day each. The Economy panel lists it as Town administration.",
    "Town focus and Empire Integrity work as before."
  ]
};
