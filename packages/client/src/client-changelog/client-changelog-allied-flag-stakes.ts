import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const ALLIED_FLAG_STAKES_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.10",
  title: "Attacks from an ally's land put that land at stake",
  why: "An attack from your flag on an ally's tile risked nothing but troops, and a House at peace with your ally couldn't strike back at it.",
  changes: [
    "If an attack from your flag on an ally's tile is beaten back, the defender takes that tile and your flag, as they would your own launch tile. Your ally's fort there prevents it",
    "Your flag on an ally's land can't attack a House your ally is allied or at truce with; Advance and March skip them from there",
    "While an attack from that flag is being fought, neither you nor your ally can send the flag home",
    "The attack screen and the tile panel warn which tile your ally stands to lose"
  ]
};
