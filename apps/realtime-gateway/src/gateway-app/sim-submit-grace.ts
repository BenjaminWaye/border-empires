import { TimeoutError, withTimeout } from "../promise-timeout.js";

// A player command submit that misses the soft timeout is usually not lost:
// the simulation thread is busy for a few seconds (bug reports d96e99f7,
// 6cf5523b) and the RPC still lands once it frees up. Racing a timeout does
// not cancel that RPC, so rejecting at the soft timeout told the player
// "Simulation unavailable" and rolled the action back while the simulation
// went on to apply it. Keep waiting on the same submission until the hard
// timeout. The RPC is still not cancelled then, so a simulation stalled past
// the hard timeout can still apply a command reported as failed; that takes a
// stall several times longer than any reported one.
export type SubmitWithGraceOptions = {
  softTimeoutMs: number;
  hardTimeoutMs: number;
  label: string;
  onSoftTimeout?: () => void;
};

export const submitWithGrace = async <T>(submission: Promise<T>, options: SubmitWithGraceOptions): Promise<T> => {
  const { softTimeoutMs, hardTimeoutMs, label } = options;
  try {
    return await withTimeout(submission, softTimeoutMs, label);
  } catch (error) {
    if (!(error instanceof TimeoutError) || hardTimeoutMs <= softTimeoutMs) throw error;
    options.onSoftTimeout?.();
    try {
      return await withTimeout(submission, hardTimeoutMs - softTimeoutMs, label);
    } catch (graceError) {
      if (graceError instanceof TimeoutError) throw new TimeoutError(label, hardTimeoutMs);
      throw graceError;
    }
  }
};

// How long a player command submit may wait in all before it is reported as
// SIMULATION_UNAVAILABLE. 12s matches how long the client keeps an
// unacknowledged frontier action waiting for sync (client-runtime-loop.ts).
export const DEFAULT_SIMULATION_SUBMIT_HARD_TIMEOUT_MS = 12_000;

// An unset, empty, non-numeric or non-positive value means the default, so a
// blank env line can't silently bring back the old single 2.5s timeout.
export const resolveSubmitHardTimeoutMs = (softTimeoutMs: number, configuredMs: number | undefined, envValue: string | undefined): number => {
  const raw = configuredMs ?? (envValue === undefined || envValue.trim() === "" ? Number.NaN : Number(envValue));
  const hardMs = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_SIMULATION_SUBMIT_HARD_TIMEOUT_MS;
  return Math.max(softTimeoutMs, hardMs);
};

type SubmittedCommand = { commandId: string; playerId: string };
type GatewayEventRecorder = (level: "info" | "warn" | "error", event: string, payload?: Record<string, unknown>) => void;

export type PlayerCommandSubmitterDeps<C extends SubmittedCommand> = {
  submit: (command: C) => Promise<void>;
  softTimeoutMs: number;
  hardTimeoutMs: number;
  slowRpcWarnMs: number;
  markSimulationReady: () => void;
  handleSubmitError: (error: unknown, ctx: { commandId: string; playerId: string }) => void;
  recordGatewayEvent: GatewayEventRecorder;
  observeRpcLatencyMs: (durationMs: number) => void;
  simulationStatus: () => { connected: boolean; lastError?: string | undefined };
};

type StageTracer = { stage: (name: string, extra?: Record<string, unknown>) => void } | null | undefined;

// The gateway's durable player command submit: soft/hard timeouts (above),
// simulation health bookkeeping, slow-RPC diagnostics and expand tracing.
export const createPlayerCommandSubmitter = <C extends SubmittedCommand>(deps: PlayerCommandSubmitterDeps<C>) =>
  (tracer: StageTracer) =>
    async (command: C): Promise<void> => {
      const rpcStartedAt = Date.now();
      tracer?.stage("gateway_rpc_start", { commandId: command.commandId });
      try {
        await submitWithGrace(deps.submit(command), {
          softTimeoutMs: deps.softTimeoutMs,
          hardTimeoutMs: deps.hardTimeoutMs,
          label: "gateway submit command",
          onSoftTimeout: () => {
            tracer?.stage("gateway_rpc_soft_timeout", { commandId: command.commandId });
            deps.recordGatewayEvent("warn", "simulation_submit_waiting_past_soft_timeout", {
              commandId: command.commandId,
              playerId: command.playerId,
              softTimeoutMs: deps.softTimeoutMs,
              hardTimeoutMs: deps.hardTimeoutMs
            });
          }
        });
        deps.markSimulationReady();
        tracer?.stage("gateway_rpc_end", { commandId: command.commandId });
      } catch (error) {
        tracer?.stage("gateway_rpc_timeout_or_error", {
          commandId: command.commandId,
          error: error instanceof Error ? error.message : String(error)
        });
        deps.handleSubmitError(error, { commandId: command.commandId, playerId: command.playerId });
        deps.recordGatewayEvent("warn", "simulation_submit_failed", {
          commandId: command.commandId,
          playerId: command.playerId,
          error: error instanceof Error ? error.message : String(error)
        });
        throw error;
      } finally {
        const rpcDurationMs = Date.now() - rpcStartedAt;
        deps.observeRpcLatencyMs(rpcDurationMs);
        if (rpcDurationMs >= deps.slowRpcWarnMs) {
          const status = deps.simulationStatus();
          deps.recordGatewayEvent("warn", "simulation_submit_rpc_slow", {
            commandId: command.commandId,
            playerId: command.playerId,
            durationMs: rpcDurationMs,
            timeoutMs: deps.softTimeoutMs,
            hardTimeoutMs: deps.hardTimeoutMs,
            simulationConnected: status.connected,
            simulationLastError: status.lastError ?? ""
          });
        }
      }
    };
