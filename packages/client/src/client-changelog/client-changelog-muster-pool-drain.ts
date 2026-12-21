import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const MUSTER_POOL_DRAIN_ENTRY: ClientChangelogEntry = {
  createdAt: 1797880446006,
  introducedIn: "2026.12.21",
  title: "Muster flags stop eating the pool",
  why: "A stopped flag kept refilling from your manpower pool, Disband promised more than it gave back, and a blocked attack or a retake's price said nothing about the flag's fill.",
  changes: [
    "A flag whose march stopped short or that is awaiting orders no longer refills from your pool until you give it new orders, attack from it, or raise its commitment",
    "Disband shows what actually returns when your pool is near its cap, e.g. Returns 52 MP · pool near full",
    "An attack blocked for want of mustered manpower says when the flag will have it, e.g. Flag fills in ~3m",
    "The attack sheet says how much the attack's flag holds from your pool, beside what one strike spends"
  ]
};
