import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AI_STALE_PALISADES_ENTRY: ClientChangelogEntry = {
  createdAt: 1798066073373,
  introducedIn: "2026.12.23",
  title: "AI Houses build fewer Palisades",
  why: "AI Houses lined their borders with Palisades and left them standing behind the front, then switched off Manufactories for want of food.",
  changes: [
    "AI Houses space their Palisades out along a border instead of lining it with them.",
    "When food runs short, an AI House takes down Palisades that no longer face a rival before it switches off working buildings."
  ]
};
