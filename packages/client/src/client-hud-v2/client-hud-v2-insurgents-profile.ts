// The Insurgents are a system owner ("barbarian-1"), not a House: they have no
// rank, career, charges or pacts, and take no deals. Tapping their name (tile
// owner label, tile dock, battle reports) opens the profile screen, which shows
// this explainer of who they are and how they fight instead of an empty House
// profile. Facts mirror docs/game-mechanics.md "Planetary Defense (barbarians)
// — camps" and lore §4 (docs/lore/galactic-lore.md).
import { PLANETARY_DEFENSE_DISPLAY_NAME } from "@border-empires/shared";
import { isPlanetaryDefenseOwnerId } from "../client-planetary-defense-style.js";

/** True for the Insurgents' owner id: the profile screen shows their explainer instead. */
export const isInsurgentsProfileId = (playerId: string | undefined): boolean => isPlanetaryDefenseOwnerId(playerId);

const SECTIONS: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "Who they are",
    body: "The planet's own defense forces, the soldiers who survived the Court's purge of this world. They answer to no House and take no deals: there is no diplomacy with them."
  },
  {
    title: "Camps and their land",
    body: "Each band holds out in a fortified camp, where its soldiers patrol. The land around a camp carries their raised-fist mark. Every tile must stay joined to its own camp: cut a tile off, or take the camp itself, and that land falls away to neutral."
  },
  {
    title: "How they fight",
    body: "A camp acts one move at a time. Its soldiers march out from the camp to the front before every attack or claim, so you can see them coming, and after each move the camp holds its ground for a minute before it strikes again. Each camp raids a House's garrisoned land only a few times per manpower window."
  },
  {
    title: "Beating them",
    body: "Take their camp and the land around it falls away. They cannot raise new garrisons, so every camp you take is gone for good, and with Pacification Routines each one pays a Coin bounty. Their camps never move: a town or harbour they seize only joins the land around a camp."
  }
];

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The profile screen body for the Insurgents; `mapFocus` adds Show on map like a House profile. */
export const insurgentsProfileHtml = (input: { id: string; mapFocus?: "seen" | "unseen" }): string => {
  const showOnMap = input.mapFocus === "seen"
    ? `<button type="button" class="v2p-action" data-v2-profile-show-map="${esc(input.id)}">Show on map</button>`
    : input.mapFocus === "unseen"
      ? `<button type="button" class="v2p-action" disabled>Not discovered yet</button>`
      : "";
  const panels = SECTIONS.map((s) => `<section class="v2p-panel"><h3>${esc(s.title)}</h3><p>${esc(s.body)}</p></section>`).join("");
  return `<div class="v2p v2p-insurgents" data-v2-scroll="profile-page" data-v2-insurgents-profile>
    <aside class="v2p-hero">
      <h2 class="v2p-name">${esc(PLANETARY_DEFENSE_DISPLAY_NAME)}</h2>
      <span class="v2p-rel v2p-rel-war">Hostile to every House</span>
      ${showOnMap}
    </aside>
    <div class="v2p-main" data-v2-scroll="profile"><div class="v2p-grid">${panels}</div></div>
  </div>`;
};
