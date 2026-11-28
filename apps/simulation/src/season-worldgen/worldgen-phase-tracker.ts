/**
 * Wraps one synchronous stage (worldgen, and the rollover stages that follow
 * it) so the simulation's main-thread task tracker can attribute it. Season rollover runs worldgen on the simulation
 * main thread between cooperative yields; before these phases were named, an
 * event_loop_blocked during a rollover listed no mainThreadTasks at all (prod
 * 2026-11-28: a 12s block with only unrelated 1-40ms AI tasks attributed).
 * Call sites pass the full phase name (worldgen stages use `worldgen_…`);
 * season rollover's tracker adds its own `season_rollover_` prefix. The task
 * must be synchronous: a returned promise would only time its creation.
 * Untracked callers (boot-time baseline regeneration, tests) pass nothing and
 * pay nothing.
 */
export type WorldgenPhaseTracker = <T>(phase: string, task: () => T) => T;

export const untrackedWorldgenPhase: WorldgenPhaseTracker = (_phase, task) => task();
