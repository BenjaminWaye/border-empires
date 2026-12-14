import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const REGISTRY_CENSUS_PREREQ_ENTRY: ClientChangelogEntry = {
  createdAt: 1797241812778,
  introducedIn: "2026.12.14",
  title: "Population Registry Dossier follows Census Office",
  why: "The Census Directorate's dossier sat under Neural Assembly Core beside the Titanium Levy, so Census Office led nowhere past the Census Hall and Vivarium.",
  changes: [
    "Population Registry Dossier now requires Census Office instead of Neural Assembly Core",
    "Titanium Levy Dossier still requires Neural Assembly Core"
  ]
};
