import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SWORN_NO_TRUCE_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.09",
  title: "No truces with your sworn Houses",
  why: "A House sworn to you kept offering a truce every day, accepting it worked, and Truces ending then listed your own vassal.",
  changes: [
    "Houses bound by fealty can't offer or accept truces with each other",
    "Swearing fealty ends any truce between the two Houses and clears their pending truce offers",
    "Truces and offers left over between sworn Houses are cleared"
  ]
};
