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
 * A raised flag keeps attacking down to this. Lower than the planner's bar
 * because the planner's worker can't see hills, rivers, shields or dormant
 * forts: without the gap a flag could be raised and struck again and again.
 */
export const AI_MIN_FLAG_ATTACK_ODDS = 0.2;

/** A new AI flag stands at least this long before poor odds may strike it, so it can never flap. */
export const AI_FLAG_POOR_ODDS_GRACE_MS = 10 * 60_000;
