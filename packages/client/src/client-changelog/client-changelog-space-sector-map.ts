import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SPACE_SECTOR_MAP_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.04",
  title: "The Sector Map is the galaxy in space",
  why: "The Sector Map was a flat panel beside a card; the galaxy it stands for, and where a new sector would go, could not be seen.",
  changes: [
    "The Sector Map fills the screen with space, the same starfield as Space View",
    "It opens zoomed in among the stars around your sectors and your nearest open neighbour; zoom out and the stars form the galaxy's disc",
    "Grey stars are unclaimed: tap one to fund a new sector on that star",
    "Every sector sits on its own star, and the galaxy adds stars as the unclaimed ones run low",
    "The selected sector's card floats over the map, or slides up from the bottom on a phone",
    "On a phone the map centres above the card, and the card folds down to its title and button",
    "A key under the zoom buttons says what the shapes mean",
    "The selected sector keeps its name on the map, however many are in view",
    "Zoomed in, the arrow keys reach the nearest unclaimed stars",
    "The galaxy glows: a warm core, haze along its arms, open sectors as bright stars, and round stars in the sky",
    "Every ring sits centred on its star, and zooming glides instead of jumping"
  ]
};
