import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const MANPOWER_BATCH_NOTIFICATION_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Phone alert when Manpower arrives",
  why: "A new batch of Manpower lands every 4 hours, but the app never told you, so you had to guess when to come back.",
  changes: [
    "In the Android and iOS apps, your phone shows a notification each time a batch of Manpower lands while the app is closed",
    "The batch that fills your pool says so, and no more alerts follow until you come back. While queued orders are taking your batches, alerts say the Manpower arrived for them instead",
    "It is on from the start: the app asks once to allow notifications when you first enter a game. Turn it off or back on under Settings > Email Notifications > Phone Notifications"
  ]
};
