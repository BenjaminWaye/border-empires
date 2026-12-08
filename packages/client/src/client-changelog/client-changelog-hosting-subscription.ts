import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const HOSTING_SUBSCRIPTION_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.08",
  title: "Hosted sectors by subscription",
  why: "Hosting moves from a one-time USD 20 sector to a USD 10 monthly subscription, so the servers running never cost more than subscriptions cover.",
  changes: [
    "My sectors offers Subscribe (USD 10 a month) and Manage; the Imperial Sector stays free",
    "Subscribers host one sector at a time, with no payment page",
    "Playing in a hosted sector needs a subscription; open sectors are joined from the Sector Map",
    "A hosted sector with fewer than 5 players three days after opening closes",
    "An invite opened before subscribing is accepted once you have subscribed"
  ]
};
