import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const ATTACK_COST_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.09",
  title: "Attacks show their cost before you send them",
  why: "Players attacked without knowing what it cost, and at Extra or Double effort the battle's strength numbers didn't add up to the win chance beside them.",
  changes: [
    "The attack confirm says how much manpower the attack spends, and whether that depends on winning",
    "It says when the fight may pause growth in your towns nearby",
    "The launch-tile warning now shows on the battle screen too",
    "Your Effective strength in a battle includes your effort, so it matches the win chance"
  ]
};
