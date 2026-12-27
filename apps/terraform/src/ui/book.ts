import { RULES } from "../rules/content.js";
import { PLACES, placesOf, type PlaceId } from "../rules/places.js";
import type { Game } from "../rules/types.js";
import { h, picture, sheet } from "./dom.js";

const KEY = "terraform-prototype-places";
let stamps: ReadonlySet<string> | undefined;
/** Every kind of place the player has ever made, on any planet. Kept in this browser. */
export const foundPlaces = (): ReadonlySet<string> => {
  if (stamps) return stamps;
  try { const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]"); stamps = new Set(Array.isArray(kept) ? kept.filter((entry): entry is string => typeof entry === "string") : []); } catch { stamps = new Set(); }
  return stamps;
};

/** Puts a stamp in the book for each new kind of place. */
export const stampPlaces = (ids: readonly PlaceId[]): void => {
  const had = foundPlaces();
  if (ids.every((id) => had.has(id))) return;
  stamps = new Set([...had, ...ids]);
  try { localStorage.setItem(KEY, JSON.stringify([...stamps])); } catch { /* Only forgets the stamp. */ }
};

/** Places can also come about overnight, so the whole map is looked over now and then. */
export const stampAll = (game: Game): void => { const [me] = game.houses; if (me) stampPlaces(placesOf(game, me).map(({ kind }) => kind.id)); };

/** One page for each kind of place: a picture, how to make it, and whether this planet or an earlier one has it. */
export const bookPages = (game: Game | undefined, art: (id: string) => string): HTMLElement => {
  const made = game?.houses[0] ? placesOf(game, game.houses[0]) : [];
  const had = foundPlaces();
  return h("div", { class: "book" }, ...PLACES.map((kind) => {
    const mine = made.find((place) => place.kind === kind);
    const secret = kind.hint !== undefined && !mine && !had.has(kind.id);
    return h("div", { class: `page${mine ? " made" : had.has(kind.id) ? " known" : ""}` },
      h("div", { class: "art" }, secret ? h("em", {}, "?") : picture(art(`place-${kind.id}`)), h("b", {}, mine ? mine.great ? "★" : "✓" : `+${RULES.placePoints}`)),
      h("strong", {}, mine ? mine.name : secret ? "A secret" : kind.name), h("small", {}, secret ? `“${kind.hint}.”` : `${kind.text}.`), !mine && had.has(kind.id) && h("small", { class: "stamp" }, "Made before"),
      mine && !mine.great && h("small", {}, `Close its ring for ${RULES.greatPlace} more, and no rival can take or burn it.`));
  }));
};

export const bookPanel = ({ game, art, close }: { readonly game: Game; readonly art: (id: string) => string; readonly close: () => void }): HTMLElement => {
  stampAll(game);
  return sheet("Places to make", `Stand the right things together and your land turns into a named place, worth ${RULES.placePoints} points, and from the next morning you can build further around it. Once every hex around it is built on by you, or sea, it becomes a great place for ${RULES.greatPlace} more. You have made ${foundPlaces().size} of ${PLACES.length} so far, on all your planets.`, close, bookPages(game, art));
};
