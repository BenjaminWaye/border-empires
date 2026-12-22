import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const HOUSE_THREAD_PHONE_ENTRY: ClientChangelogEntry = {
  createdAt: 1797890208853,
  introducedIn: "2026.12.21",
  title: "Letters and counters on a phone",
  why: "On a phone, a House thread with a truce or oath row hid the reply box under the tab bar; Counter started on Swear fealty for a House already sworn; long letters were cut at 280 characters without a word.",
  changes: [
    "A House thread scrolls on short phones and the reply box stays in view above the tab bar",
    "The reply box counts characters out of 280 and never cuts your text: over the limit it says how much to trim before sending",
    "A House already sworn to a liege starts a deal or counter on Demand fealty and is told why; Swear fealty is still allowed"
  ]
};
