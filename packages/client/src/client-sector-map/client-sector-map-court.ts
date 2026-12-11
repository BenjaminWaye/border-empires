// The Court and the Planets on the Sector Map. The strategic ("Court") map and
// the Sector Map were one galaxy drawn twice: both put the Core in the middle
// and place a world with the same hash (strategicPosition). They are one map
// now (owner, 2026-12-11): Space View opens the Sector Map, which draws the
// Court at its centre and every Planet where the Court map drew it, beside the
// running Sector Contests. Pressing the Court opens its panel; pressing a
// Planet flies Space View's 3D camera to it.
import type { SpacePlanetViewModel } from "../client-space-view/client-space-view-state.js";
import { shouldLabelSystem, strategicPosition } from "../client-space-view/client-strategic-map/client-strategic-map-layout.js";
import type { SectorMapCourtStatus } from "./client-sector-map-court-layer.js";
import { DRAW_MARGIN_PERCENT, projectToBox, type SectorMapView } from "./client-sector-map-clusters.js";

/** What the map needs of a Planet: Space View's own view model. */
export type SectorMapPlanet = Pick<SpacePlanetViewModel, "seasonId" | "label" | "state" | "underThreat" | "ownerKey">;

/** Given when the map is opened from Space View: the Court is pressable and the Planets are drawn. */
export type SectorMapCourt = {
  planets: () => readonly SectorMapPlanet[];
  onSelectCourt: () => void;
  onSelectPlanet: (seasonId: string) => void;
  /** Probes, raids and marks to draw (client-sector-map-court-layer.ts); none when left out. */
  status?: () => SectorMapCourtStatus;
};

export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const at = (place: { left: number; top: number }): string => `left:${place.left}%;top:${place.top}%`;

/** The Core: "The Court", a button, when the map came from Space View; otherwise a landmark. */
export const sectorMapCoreHtml = (view: SectorMapView, court: boolean): string => {
  const place = projectToBox(view, 0, 0);
  return court
    ? `<button type="button" class="sector-map-core is-court" style="${at(place)}" data-sector-map-court aria-label="The Court"><span>The Court</span></button>`
    : `<div class="sector-map-core" style="${at(place)}" aria-hidden="true"><span>The Core</span></div>`;
};

const planetClass = (planet: SectorMapPlanet): string =>
  ["sector-map-planet", `is-${planet.state}`, planet.underThreat ? "is-threatened" : ""].filter(Boolean).join(" ");

/**
 * Every Planet inside the view (and a margin past it), on the spot the Court map gave it. Only notable ones
 * (the player's own, contested, threatened) carry a name, as on the Court map, so hundreds stay readable.
 */
export const sectorMapPlanetsHtml = (planets: readonly SectorMapPlanet[], view: SectorMapView, marginPercent = DRAW_MARGIN_PERCENT): string =>
  planets
    .map((planet) => {
      const point = strategicPosition(planet.seasonId);
      const place = projectToBox(view, point.x, point.y);
      if (place.left < -marginPercent || place.left > 100 + marginPercent || place.top < -marginPercent || place.top > 100 + marginPercent) return "";
      const labelled = shouldLabelSystem({ ...planet, tier: "PLANET" });
      return `<button type="button" class="${planetClass(planet)}" style="${at(place)}" data-sector-map-planet="${escapeHtml(planet.seasonId)}" tabindex="-1" aria-label="${escapeHtml(planet.label)}">
        <span class="sector-map-planet-dot" aria-hidden="true"></span>${labelled ? `<span class="sector-map-planet-label">${escapeHtml(planet.label)}</span>` : ""}
      </button>`;
    })
    .join("");
