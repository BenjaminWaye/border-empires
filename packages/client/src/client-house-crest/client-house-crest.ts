import { COSMETIC_CATALOG, CREST_COSMETIC_IDS, isCrestCosmeticId, ownedWithFreeCosmetics, type CrestCosmeticId } from "@border-empires/shared";

import type { ClientState } from "../client-state/client-state.js";
import { insigniaInk, insigniaSvg } from "./client-house-crest-insignia.js";
import { esc } from "./client-crest-escape.js";
import "./client-house-crest.css";

// House emblems: the cut-corner insignia in the House colour bearing the
// House's crest, or its initial when it has none (client-house-crest-insignia.ts).
// The element holding a face takes the class `house-emblem`, which lays the
// insignia under it. Cosmetic only (docs/cosmetics.md).

/** The crest a House shows, or undefined for its letter. */
export const crestFor = (state: Pick<ClientState, "playerCosmetics">, playerId: string | undefined): CrestCosmeticId | undefined => {
  const crest = playerId ? state.playerCosmetics.get(playerId)?.crest : undefined;
  return isCrestCosmeticId(crest) ? crest : undefined;
};

/** What goes inside a `.house-emblem`: the insignia in `color`, bearing the crest when set, otherwise `letters` (escaped). */
export const emblemFaceHtml = (letters: string, crest: CrestCosmeticId | undefined, color: string): string =>
  crest ? insigniaSvg(color, crest)
    : `${insigniaSvg(color, undefined)}<span class="house-emblem-letter" style="color:${insigniaInk(color)}">${esc(letters)}</span>`;

/** The emblem's initial for a House name. */
export const emblemInitial = (name: string): string => (name.trim()[0] ?? "?").toUpperCase();

const LABEL_BY_ID: ReadonlyMap<string, string> = new Map(COSMETIC_CATALOG.map((entry) => [entry.id, entry.label]));

/** The crest's name, for titles and screen readers. */
export const crestLabel = (crest: CrestCosmeticId): string => LABEL_BY_ID.get(crest) ?? "Crest";

/** The crests this account may show: every free crest plus any it was granted. */
export const availableCrests = (state: Pick<ClientState, "ownedCosmetics">): CrestCosmeticId[] => {
  const owned = new Set<string>(ownedWithFreeCosmetics(state.ownedCosmetics));
  return CREST_COSMETIC_IDS.filter((id) => owned.has(id));
};
