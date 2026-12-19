import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AFC_CAPTURES_FORTS_ENTRY: ClientChangelogEntry = {
  createdAt: 1797699004144,
  introducedIn: "2026.12.19",
  title: "AFC landings capture forts",
  why: "An AFC landing blew up every fort in its 3×3 landing zone, yours included, so forts were simply lost.",
  changes: [
    "A landing never destroys a standing fort. Your own Palisades and Forts anywhere in the landing zone stay, and their tiles join the AFC.",
    "A hostile House's fort in the landing zone becomes yours with its tile, at the tier it stands at. A fort still on its first build has nothing standing yet and is destroyed like any unfinished building.",
    "The Build AFC warning names each fort you'll take over, for example \"Captures Rival's Thunder Bastion\"."
  ]
};
