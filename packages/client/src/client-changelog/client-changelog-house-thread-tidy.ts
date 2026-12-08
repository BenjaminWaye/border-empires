import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const HOUSE_THREAD_TIDY_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.08",
  title: "Clearer House messages",
  why: "On phones a blocked House said so at the very bottom of an empty thread, and \"◁ Deal\" looked like the main button.",
  changes: [
    "\"◁ Deal\" in a thread is a plain back link, like \"◁ All empires\", and both are easier to tap",
    "A House you blocked shows \"Blocked\" next to Unblock at the top of the thread, even while you report it",
    "Both tile counts in a House's deal are in bold; on phones the header no longer wraps Profile onto its own line",
    "Report, Unblock and the report flag on each message are easier to tap on phones"
  ]
};
