import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AI_TURNS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797241824916,
  introducedIn: "2026.12.14",
  title: "AI Houses play in turns",
  why: "AI Houses spent their manpower the moment it refilled, then kept watching the map for hours with nothing to spend.",
  changes: [
    "An AI House now takes its turn when its manpower refills every 4 hours, plays until it has nothing left to do (30 minutes at most), then rests until its next refill, as a player would.",
    "Diplomacy never rests: an AI House still answers your offers and asks for peace when attacked."
  ]
};
