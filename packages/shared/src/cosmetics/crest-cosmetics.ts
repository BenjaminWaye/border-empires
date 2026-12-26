// House crests: the charge drawn on a House's emblem in place of its initial
// (owner decision 2026-11-27, docs/cosmetics.md "House crests"). The emblem's
// field stays the House colour, so a crest never hides who a House is.
//
// The first twelve are free: `free: true` means every account owns them
// without a grant. The rest are paid crests, sold one by one in the web shop
// for USD 0.99 each (PAID_CREST_PRODUCTS) and granted like any other
// cosmetic. Ids are stored and sent on the wire: never rename one, and keep
// the free crests first and in this order (default-house-crest.ts hashes
// guests onto them by position).
//
// No crown: a crown would read as the earned Duke title.
//
// Since 2026-12-22 every crest is drawn as an aether-age insignia (owner
// decision; docs/cosmetics.md), and the free crests carry aether-age names
// (Cog became Drive cog, Kraken Void kraken, ...). Only labels changed: the
// ids are what accounts own and wear.

export const CREST_COSMETICS = [
  { id: "crest-cog", slot: "crest", free: true, label: "Drive cog", description: "A starship's drive cog." },
  { id: "crest-anchor", slot: "crest", free: true, label: "Grav anchor", description: "A grav anchor, flukes spread." },
  { id: "crest-tower", slot: "crest", free: true, label: "Relay spire", description: "A relay spire sending its signal." },
  { id: "crest-lighthouse", slot: "crest", free: true, label: "Beacon", description: "A beacon on its mast, casting its light." },
  { id: "crest-airship", slot: "crest", free: true, label: "Corvette", description: "A corvette under way." },
  { id: "crest-spanners", slot: "crest", free: true, label: "Crossed drivers", description: "Two drivers crossed." },
  { id: "crest-gear-wing", slot: "crest", free: true, label: "Thrust wing", description: "A cog with one thrust wing." },
  { id: "crest-key", slot: "crest", free: true, label: "Cipher key", description: "A cipher key." },
  { id: "crest-compass", slot: "crest", free: true, label: "Nav star", description: "A navigation star in its ring." },
  { id: "crest-kraken", slot: "crest", free: true, label: "Void kraken", description: "A void kraken rising." },
  { id: "crest-stag", slot: "crest", free: true, label: "Stag", description: "A stag's head." },
  { id: "crest-hammer", slot: "crest", free: true, label: "Forge hammer", description: "A forge hammer." },
  // Paid crests (owner request 2026-12-15): USD 0.99 each.
  { id: "crest-phoenix", slot: "crest", label: "Phoenix", description: "A phoenix rising, wings spread, trailing flame." },
  { id: "crest-dragon", slot: "crest", label: "Dragon", description: "A horned dragon's head, jaws open." },
  { id: "crest-wolf", slot: "crest", label: "Dire wolf", description: "A dire wolf's head, ears back, eyes narrowed." },
  { id: "crest-sun-lion", slot: "crest", label: "Sun lion", description: "A lion's head in a blazing mane." },
  { id: "crest-eclipse", slot: "crest", label: "Eclipse", description: "A dark moon crossing a burning sun." },
  { id: "crest-orrery", slot: "crest", label: "Orrery", description: "A world and its moons on their brass rings." },
  { id: "crest-storm-cog", slot: "crest", label: "Storm cog", description: "A thunderbolt in a great cog." },
  { id: "crest-ouroboros", slot: "crest", label: "Ouroboros", description: "A serpent devouring its own tail." },
  // Waystation crests (owner decision 2026-12-21): devices of the aether age,
  // marked as finds by a dashed keyline in the insignia. Found now and then in a waystation (waystation-cosmetics.ts)
  // and also sold for USD 0.99 each.
  { id: "crest-world-engine", slot: "crest", waystationDrop: true, label: "World Engine", description: "The lost World Engine: a ring around a burning point of aether." },
  { id: "crest-aether-lance", slot: "crest", waystationDrop: true, label: "Aether lance", description: "An energy lance, its blade alight." },
  { id: "crest-starship", slot: "crest", waystationDrop: true, label: "Starship", description: "A starship climbing, engines lit." },
  { id: "crest-comet", slot: "crest", waystationDrop: true, label: "Comet", description: "A comet with a long tail." },
  { id: "crest-reactor", slot: "crest", waystationDrop: true, label: "Reactor core", description: "A six-sided reactor core around a glowing heart." },
  { id: "crest-nova", slot: "crest", waystationDrop: true, label: "Nova", description: "A star bursting into light." }
] as const;

type CrestEntry = (typeof CREST_COSMETICS)[number];
type PaidCrestId = Exclude<CrestEntry, { free: true }>["id"];

/** One-time price of each paid crest, in US cents. */
export const PAID_CREST_PRICE_USD_CENTS = 99;

/** A crest product: its id is the crest's own id, and it grants that one crest. */
type CrestProduct<Id extends PaidCrestId = PaidCrestId> = { readonly id: Id; readonly name: string; readonly priceUsdCents: number; readonly grants: readonly [Id] };

const crestProduct = <Id extends PaidCrestId>(id: Id, label: string): CrestProduct<Id> => ({
  id, name: `${label} crest`, priceUsdCents: PAID_CREST_PRICE_USD_CENTS, grants: [id]
});

/** Every paid crest as a shop product (COSMETIC_PRODUCTS). */
export const PAID_CREST_PRODUCTS = [
  crestProduct("crest-phoenix", "Phoenix"),
  crestProduct("crest-dragon", "Dragon"),
  crestProduct("crest-wolf", "Dire wolf"),
  crestProduct("crest-sun-lion", "Sun lion"),
  crestProduct("crest-eclipse", "Eclipse"),
  crestProduct("crest-orrery", "Orrery"),
  crestProduct("crest-storm-cog", "Storm cog"),
  crestProduct("crest-ouroboros", "Ouroboros"),
  crestProduct("crest-world-engine", "World Engine"),
  crestProduct("crest-aether-lance", "Aether lance"),
  crestProduct("crest-starship", "Starship"),
  crestProduct("crest-comet", "Comet"),
  crestProduct("crest-reactor", "Reactor core"),
  crestProduct("crest-nova", "Nova")
] as const;
