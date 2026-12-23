// The two commands that grant a one-off look at the map (a waystation's
// ACTIVATE_WAYSTATION, an AI envoy's AI_ENVOY_REVEAL), wired from runtime.ts
// as one spread so that oversized file doesn't grow.
import type { CommandEnvelope } from "@border-empires/sim-protocol";

import { isTileVisibleToPlayer, type MusterVisibilityDeps } from "../runtime-muster-tick/muster-visibility.js";
import type { RuntimeCommandDispatchHandlers } from "../runtime-command-dispatch.js";
import type { TemporaryRevealRuntimeInput } from "../temporary-reveal-tick/temporary-reveal-tick.js";
import type { VisibilityCoverageTracker } from "../visibility-coverage-cache.js";
import { handleActivateWaystationCommand } from "../waystation-activation/waystation-activation-command.js";
import { handleAiEnvoyRevealCommand } from "./ai-envoy-reveal.js";

export type RevealCommandDispatchDeps = {
  temporaryRevealContext: () => TemporaryRevealRuntimeInput;
  /** Players, tiles, the dock network and vision coverage (runtime state). */
  state: MusterVisibilityDeps & { visibilityCoverage: VisibilityCoverageTracker };
  emitPlayerStateUpdate: (command: Pick<CommandEnvelope, "commandId" | "playerId">) => void;
  activateWaystationAt: (key: string, x: number, y: number, playerId: string, commandId: string) => void;
};

export const revealCommandDispatchHandlers = (
  deps: RevealCommandDispatchDeps
): Pick<RuntimeCommandDispatchHandlers, "handleActivateWaystationCommand" | "handleAiEnvoyRevealCommand"> => ({
  handleActivateWaystationCommand: (command) =>
    handleActivateWaystationCommand(
      { ...deps.temporaryRevealContext(), visibilityCoverage: deps.state.visibilityCoverage, emitPlayerStateUpdate: deps.emitPlayerStateUpdate },
      command,
      deps.activateWaystationAt
    ),
  handleAiEnvoyRevealCommand: (command) => {
    const reveal = deps.temporaryRevealContext();
    handleAiEnvoyRevealCommand({
      now: reveal.now,
      players: deps.state.players,
      tiles: deps.state.tiles,
      isTileVisibleToPlayer: (playerId, x, y) => isTileVisibleToPlayer(deps.state, playerId, x, y),
      visibilityCoverage: deps.state.visibilityCoverage,
      visionTransitionCallbacks: reveal.visionTransitionCallbacks,
      pendingReveals: reveal.pendingTemporaryReveals,
      emitEvent: reveal.emitEvent
    }, command);
  }
});
