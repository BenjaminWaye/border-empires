import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const APP_UPDATE_ALERT_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "The phone app tells you when an update is out",
  why: "Android and iPhone players could keep playing an old version of the app without knowing a newer one was in the store.",
  changes: [
    "When a newer version is on Google Play or the App Store, the app says so as it starts",
    "Tap Update to get it, or Later to keep playing"
  ]
};
