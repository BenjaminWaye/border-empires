// Rare-event diagnostic for the worker AI producer: a single ai tick that
// crossed the 1s threshold. Per-phase histograms aren't enough — the sample
// is what each outlier tick was actually doing.
type SlowAiTickSample = {
  durationMs: number;
  planRequestCount: number;
  submitCount: number;
  preplanWaitMs: number;
  queueDepthAiAtStart: number;
  pendingPlayerSyncAtStart: boolean;
  pendingTileDeltasAtStart: number;
  iterationOrderLength: number;
  lastPlayerId?: string;
  lastCommandType?: string;
};

export const createSlowAiTickLogger =
  (emitLog: (level: "warn", message: string, payload: Record<string, unknown>) => void) =>
  (sample: SlowAiTickSample): void => {
    emitLog("warn", "simulation ai tick slow", { phase: "ai_tick_slow", ...sample });
  };
