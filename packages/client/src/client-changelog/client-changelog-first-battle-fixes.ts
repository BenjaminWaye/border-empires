import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const FIRST_BATTLE_FIXES_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "First battle: honest odds and no silent losses",
  why: "New players saw 100% on an attack that failed, lost tiles with no reason given and hit a flag that stalled.",
  changes: [
    "Attack Connected Region and multi-tile attacks show their lowest win chance and the tile it belongs to",
    "Attacks that could fail say which tile you lose if they are beaten back; a fort there prevents it",
    "A beaten-back attack that cost its launch tile says so and why, flag attacks included",
    "A marching flag held up by a fight says it is waiting for it, not that no target is in range",
    "The March To sheet says when the flag fills before it marches",
    "Garrison is greyed out on a tile under attack, with how long until it is free",
    "Chronicle Ahead lists marching flags and attacks under way",
    "Tiles lost while you are playing no longer show under Lost while you were away",
    "The Under attack banner no longer covers the close buttons of open sheets",
    "A march sent against one House no longer attacks another House on the way; it stops and says whose land blocks it",
    "Attacking several tiles reuses the flag still being raised instead of cancelling the rest as flags full",
    "A flag's Combat reports include the manual attacks it paid for",
    "The March To prompt is no longer squeezed into a narrow box on phones",
    "The guide's free drone flight only goes to a camp it can reach past known borders, and is never charged",
    "A march that can't reach its target says so on the flag and in the tracker, and isn't offered again",
    "The tracker suggests another Manufactory, not a Manufactory, once you have one",
    "The guide's first battle picks a camp you can march to by land, and says so when there is no land route yet"
  ]
};
