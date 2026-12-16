import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const PLAIN_QUEUE_WORDING_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.10",
  title: "Plainer queue and delay messages",
  why: "Queue cards and delay alerts used developer terms such as \"durable server slot\" and \"authoritative result\".",
  changes: [
    "Queued garrisons and builds say \"Up to 20 garrisons and builds queued. Cancel any time before it starts.\"",
    "Planned actions say they are kept on this device only",
    "Slow attack and expansion alerts say \"No reply within 2 seconds\" and what happens next"
  ]
};
