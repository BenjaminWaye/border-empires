import type { PlaceId } from "../rules/places.js";
import { hash } from "./layout.js";
import type { ModelId } from "./models.js";
import type { Standing } from "./pieces.js";

/** A place on the map, drawn with its own landmark. */
export type Landmark = { readonly hex: number; readonly id: PlaceId; readonly color: string; readonly name: string; readonly mine: boolean; readonly great?: boolean };
const MODELS: Readonly<Record<PlaceId, ModelId>> = { harbour: "lighthouse", garden: "fountain", heartwood: "treehouse", lagoon: "pavilion", yard: "crane", belt: "windmill", mangrove: "pavilion", elders: "treehouse", terraces: "fountain", quarter: "crane", port: "lighthouse", works: "treehouse", crossing: "fountain", plaza: "fountain", island: "pavilion", polder: "windmill", court: "fountain", commons: "treehouse" };
/** Where on its hex a landmark stands, clear of what is already there. */
const OFFSET: Readonly<Record<PlaceId, number>> = { harbour: 1.12, garden: 1.1, heartwood: 0, lagoon: 0, yard: 1.08, belt: 0, mangrove: 0, elders: 0, terraces: 1.1, quarter: 1.08, port: 1.12, works: 1.08, crossing: 1.1, plaza: 1.1, island: 1.08, polder: 1.08, court: 1.1, commons: 0 };

export const landmarksOf = (places: readonly Landmark[], bornAt: ReadonlyMap<number, number>): Standing[] => places.map(({ hex, id, color, great }) => {
  const angle = Math.floor(hash(hex, 21) * 6) * (Math.PI / 3) + Math.PI / 6;
  return { hex, what: MODELS[id], color, bornAt: bornAt.get(hex) ?? -1e6, turn: 0.4, ...(great ? { grand: true } : {}), shift: [Math.cos(angle) * OFFSET[id], Math.sin(angle) * OFFSET[id]] };
});
