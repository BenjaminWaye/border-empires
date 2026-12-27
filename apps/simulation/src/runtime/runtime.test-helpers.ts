import { DEFAULT_AUTO_SETTLE_PREFS, INSTANT_GARRISON_COUNT } from "@border-empires/shared";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import type { DomainPlayer } from "@border-empires/game-domain";
import { createSeedPlayers } from "../seed-state/seed-state.js";
import type { RuntimePlayer } from "../runtime-types.js";
import type { SimulationRuntime } from "./runtime.js";

// Shared across every buildPlayer() call that doesn't override mods — frozen so an
// in-place mutation (e.g. `player.mods.attack = 2`) throws instead of silently
// cross-contaminating every other test player built without a `mods` override.
const DEFAULT_MODS = Object.freeze({ attack: 1, defense: 1, income: 1, vision: 1 });

/**
 * Builds a `RuntimePlayer` for the `initialPlayers` map. Covers the shape every
 * runtime test needs by default; pass `overrides` for anything a specific test
 * cares about (points, manpower, techIds, strategicResources, ...).
 */
export const buildPlayer = (id: string, overrides: Partial<RuntimePlayer> = {}): RuntimePlayer => ({
  id,
  isAi: false,
  points: 100,
  manpower: 150,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: DEFAULT_MODS,
  techRootId: "rewrite-local",
  allies: new Set<string>(),
  autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS },
  // Past the first INSTANT_GARRISON_COUNT free garrisons, so a fixture's
  // garrisons run on the normal timer; pass lifetimeGarrisons: 0 to test those.
  lifetimeGarrisons: INSTANT_GARRISON_COUNT,
  ...overrides
});

/**
 * The default seed players (what a runtime with no initialPlayers gets), past
 * their free instant garrisons, so tests that drive a garrison's timer still
 * see one. Pair with frontierClaimDurationMsAt for the delay.
 */
export const garrisonVeteranSeedPlayers = (): Map<string, DomainPlayer> => {
  const players = createSeedPlayers("default");
  for (const player of players.values()) player.lifetimeGarrisons = INSTANT_GARRISON_COUNT;
  return players;
};

/** `buildPlayer()` plus a zeroed strategicResources block, for tests that read/mutate resources. */
export const testRuntimePlayer = (id: string, overrides: Partial<RuntimePlayer> = {}): RuntimePlayer =>
  buildPlayer(id, { strategicResources: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }, ...overrides });

/** The recurring "1000pt / 10k-manpower AI opponent" shape used across combat/siege tests. */
export const buildAiOpponent = (overrides: Partial<RuntimePlayer> = {}): RuntimePlayer =>
  buildPlayer("player-2", { isAi: true, points: 1_000, manpower: 10_000, ...overrides });

/** The player presses Redeploy: a knocked-out human House lands only on REDEPLOY_HOUSE. */
export const submitRedeployHouse = (runtime: SimulationRuntime, playerId: string, commandId = `redeploy-${playerId}`): void => {
  runtime.submitCommand({ commandId, sessionId: `session-${playerId}`, playerId, clientSeq: 900, issuedAt: 1_000, type: "REDEPLOY_HOUSE", payloadJson: "{}" });
};

/** Attaches a listener and returns the array it appends every emitted event to. */
export const collectEvents = (runtime: SimulationRuntime): SimulationEvent[] => {
  const seen: SimulationEvent[] = [];
  runtime.onEvent((event) => {
    seen.push(event);
  });
  return seen;
};

export { afcModuleFixtureTile } from "../afc-test-fixture/afc-test-fixture.js";

/**
 * What a listener sees when cmd-1's capturing ATTACK is submitted and then
 * resubmitted (same command id, or same player seq): the original run, then
 * the replay of its recorded events. The capture respawns player-2, whose new
 * reach is persisted as a REACH_BORDER_CHANGED diff; the replay deliberately
 * omits it, since border diffs are never replay-cached. The reach pushes sent
 * once the fight resolves carry their own command id, so they are not replayed.
 */
export const DUPLICATE_ATTACK_REPLAY_EVENTS: readonly string[] = [
  "COMMAND_ACCEPTED:cmd-1",
  "PLAYER_MESSAGE:cmd-1",
  "COMBAT_RESOLVED:cmd-1",
  "PLAYER_MESSAGE:cmd-1",
  "PLAYER_MESSAGE:house-fallen:cmd-1:player-2", // player-1 took its last land; not replayed for the duplicate
  "REACH_BORDER_CHANGED:cmd-1:respawn:player-2",
  "TILE_DELTA_BATCH:cmd-1",
  "PLAYER_MESSAGE:reach-update:resolved:cmd-1",
  "TILE_DELTA_BATCH:reach-contested:reach-update:resolved:cmd-1",
  "COMMAND_ACCEPTED:cmd-1",
  "PLAYER_MESSAGE:cmd-1",
  "COMBAT_RESOLVED:cmd-1",
  "PLAYER_MESSAGE:cmd-1",
  "TILE_DELTA_BATCH:cmd-1"
];
