import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const MARCH_APPROVAL_ENTRY: ClientChangelogEntry = {
  createdAt: 1798093290335,
  introducedIn: "2026.12.24",
  title: "Marches keep to what you approved",
  why: "One yes to an attack on the way used to cover every later attack on that route.",
  changes: [
    "Expand To makes only the attacks it asked about, on the Houses it named. If the way there needs another, it waits, and its tile offers Approve attack or Cancel.",
    "The march sheet names a town, AFC or building you could lose if a fight is beaten back.",
    "Your empire fell still says who took it and when after a server restart.",
    "Aether Bridge's card says you can't land on a rival's land covered by their active Aether Tower.",
    "On phones, the attack sheet stays where you scrolled when you pick an option."
  ]
};
