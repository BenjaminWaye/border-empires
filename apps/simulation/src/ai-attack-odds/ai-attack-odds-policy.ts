// How good an attack on a rival House must look before an AI House takes it.
// Losing an attack costs the staged manpower and usually the launch tile too,
// so below these odds the House arms itself or picks another tile instead.
//
// For scale (shared frontier-combat.ts): two evenly armed Houses give ~37% on a
// plain garrison and ~29% on a town. An attacker without weapons factories
// facing a House that has them gets ~13%; an even fight against a Fort ~9%.

/** The planner raises a flag or orders an attack only against a tile at least this likely to fall. */
export const AI_MIN_PLANNED_ATTACK_ODDS = 0.25;

/**
 * A raised flag keeps attacking down to this. Lower than the planner's bar, so
 * a small term the planner's worker can't see doesn't undo its choice. A large
 * one (a full shield, hills behind a river) still does: then the flag is struck
 * and its targets are left alone for a while (poor-odds-memory.ts).
 */
export const AI_MIN_FLAG_ATTACK_ODDS = 0.2;

/** A new AI flag stands at least this long before poor odds may strike it, so it can never flap. */
export const AI_FLAG_POOR_ODDS_GRACE_MS = 10 * 60_000;

/**
 * With regiments on, an AI flag brings this many regiments' manpower for every unit defending guarded land, the
 * militia included: the same 2:1 a human flag sends by default (regiment-flag-sizing.ts).
 */
export const AI_REGIMENT_ATTACK_RATIO = 2;

/**
 * An AI House stakes at most this share of its manpower cap on one battle against regiments: enough for a House of
 * one City (cap 600) to go for land one regiment guards (400), and no more.
 */
export const AI_FLAG_BATTLE_POOL_SHARE = 0.8;
