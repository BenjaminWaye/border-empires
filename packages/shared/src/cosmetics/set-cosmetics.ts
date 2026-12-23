// Set skins (owner decision 2026-12-23, docs/cosmetics.md "Set skins"): one
// themed look across everything rivals see of a House -- its muster
// standard, its ancillaries and its buildings -- sold together as one set.
// Silhouettes never change, and the House colour stays where it is on the
// default look (the flag's field, the plinth's band, the soldiers, the
// territory tint), so a set never hides whose a building is.
//
// A set is sold only as a whole. Its pieces are not sold one by one, but each
// can turn up when a player opens a waystation (`waystationDrop: true`), and
// an account that has found every piece owns the set: ownership is per
// cosmetic, so the shop counts the set as owned once all its grants are.
//
// Owner decision 2026-12-23: a set charges only for the pieces the account is
// missing. Each piece has a fixed share of the set price (`pieceSharesUsdCents`,
// summing exactly to the price); the order costs the shares of the missing
// pieces, and an account that owns every piece cannot buy the set. Buying it
// still grants every piece (cosmeticOrderAmountCents in cosmetics.ts).
//
// Void Legion, the first set: matte black and dark gunmetal with glowing
// aether-cyan light seams. No gold: gold is the Count's.

/** One-time shop price of the Void Legion set, in US cents. */
export const VOID_LEGION_SET_PRICE_USD_CENTS = 799;

export const SET_COSMETICS = [
  {
    id: "flag-void-legion",
    slot: "musterFlag",
    waystationDrop: true,
    label: "Void Legion standard",
    description: "A muster standard with matte black side bands traced in glowing aether circuitry, on a dark gunmetal crossbar and a plinth ringed in cyan light."
  },
  {
    id: "buildings-void-legion",
    slot: "buildings",
    waystationDrop: true,
    label: "Void Legion buildings",
    description: "Your towns and forts in matte black armour and dark gunmetal, seamed with glowing aether-cyan light."
  }
] as const;

/** The set as a shop product. It also grants the Void plate ancillaries (waystation-cosmetics.ts), which are sold on their own too. */
export const SET_PRODUCTS = [
  {
    id: "set-void-legion",
    name: "Void Legion set",
    priceUsdCents: VOID_LEGION_SET_PRICE_USD_CENTS,
    grants: ["flag-void-legion", "ancillaries-void-plate", "buildings-void-legion"],
    /** What each piece adds to the order when it is missing; sums to the set price. */
    pieceSharesUsdCents: { "flag-void-legion": 300, "ancillaries-void-plate": 99, "buildings-void-legion": 400 }
  }
] as const;
