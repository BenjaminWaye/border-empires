import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const F15_R2_DIPLOMACY_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.28",
  title: "Offers say what you pressed",
  why: "An offer sent from an Alliance button came back as refused fealty, sent truces went unlogged, and a truce offer to a player showed nothing.",
  changes: [
    "An alliance offer is sent and recorded as its button reads: Alliance, Swear fealty or Demand fealty",
    "Chronicle Yours now lists the truces you offer and the truce offers refused, by you or by them",
    "A sent truce or alliance offer flashes a marker on the map, on their land or else on yours",
    "A refused truce says how much more coin the House wanted than you offered",
    "AI Houses weigh your offer against the coin you hold now, not what you held when you logged in"
  ]
};
