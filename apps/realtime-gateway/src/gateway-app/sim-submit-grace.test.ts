import { afterEach, describe, expect, it, vi } from "vitest";

import { TimeoutError } from "../promise-timeout.js";
import { createPlayerCommandSubmitter, DEFAULT_SIMULATION_SUBMIT_HARD_TIMEOUT_MS, resolveSubmitHardTimeoutMs, submitWithGrace } from "./sim-submit-grace.js";

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe("submitWithGrace", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves a submit the simulation answers after the soft timeout", async () => {
    vi.useFakeTimers();
    const submission = deferred<void>();
    const onSoftTimeout = vi.fn();
    const result = submitWithGrace(submission.promise, { softTimeoutMs: 2_500, hardTimeoutMs: 12_000, label: "submit", onSoftTimeout });
    let settled: "resolved" | "rejected" | undefined;
    result.then(() => { settled = "resolved"; }, () => { settled = "rejected"; });

    await vi.advanceTimersByTimeAsync(3_200);
    expect(onSoftTimeout).toHaveBeenCalledTimes(1);
    expect(settled).toBeUndefined();

    submission.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe("resolved");
  });

  it("fails with a TimeoutError naming the hard timeout once that passes", async () => {
    vi.useFakeTimers();
    const submission = deferred<void>();
    const result = submitWithGrace(submission.promise, { softTimeoutMs: 2_500, hardTimeoutMs: 12_000, label: "submit" });
    const assertion = expect(result).rejects.toThrow(new TimeoutError("submit", 12_000).message);
    await vi.advanceTimersByTimeAsync(12_000);
    await assertion;
  });

  it("passes a non-timeout failure straight through", async () => {
    const error = new Error("channel closed");
    await expect(
      submitWithGrace(Promise.reject(error), { softTimeoutMs: 2_500, hardTimeoutMs: 12_000, label: "submit" })
    ).rejects.toBe(error);
  });

  it("keeps the old single timeout when the hard timeout is not longer", async () => {
    vi.useFakeTimers();
    const onSoftTimeout = vi.fn();
    const result = submitWithGrace(new Promise<void>(() => undefined), { softTimeoutMs: 500, hardTimeoutMs: 500, label: "submit", onSoftTimeout });
    const assertion = expect(result).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(500);
    await assertion;
    expect(onSoftTimeout).not.toHaveBeenCalled();
  });
});

describe("resolveSubmitHardTimeoutMs", () => {
  it("uses the default for an unset, blank, invalid or non-positive value", () => {
    for (const envValue of [undefined, "", "  ", "abc", "0", "-5"]) {
      expect(resolveSubmitHardTimeoutMs(2_500, undefined, envValue)).toBe(DEFAULT_SIMULATION_SUBMIT_HARD_TIMEOUT_MS);
    }
  });

  it("takes the option, then the env value, never below the soft timeout", () => {
    expect(resolveSubmitHardTimeoutMs(2_500, 8_000, "20000")).toBe(8_000);
    expect(resolveSubmitHardTimeoutMs(2_500, undefined, "20000")).toBe(20_000);
    expect(resolveSubmitHardTimeoutMs(2_500, undefined, "1000")).toBe(2_500);
  });
});

describe("createPlayerCommandSubmitter", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = (submission: Promise<void>) => {
    const deps = {
      submit: vi.fn(() => submission),
      softTimeoutMs: 2_500,
      hardTimeoutMs: 12_000,
      slowRpcWarnMs: 1_000,
      markSimulationReady: vi.fn(),
      handleSubmitError: vi.fn(),
      recordGatewayEvent: vi.fn(),
      observeRpcLatencyMs: vi.fn(),
      simulationStatus: () => ({ connected: true })
    };
    const tracer = { stage: vi.fn() };
    const run = createPlayerCommandSubmitter(deps)(tracer)({ commandId: "cmd-1", playerId: "player-1" });
    return { deps, tracer, run };
  };

  it("does not count a late answer as a simulation failure", async () => {
    vi.useFakeTimers();
    const submission = deferred<void>();
    const { deps, tracer, run } = setup(submission.promise);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(deps.handleSubmitError).not.toHaveBeenCalled();
    expect(tracer.stage).toHaveBeenCalledWith("gateway_rpc_soft_timeout", { commandId: "cmd-1" });
    submission.resolve();
    await run;
    expect(deps.markSimulationReady).toHaveBeenCalledTimes(1);
    expect(deps.handleSubmitError).not.toHaveBeenCalled();
    expect(deps.recordGatewayEvent).toHaveBeenCalledWith("warn", "simulation_submit_waiting_past_soft_timeout", expect.objectContaining({ commandId: "cmd-1" }));
  });

  it("reports a hard timeout to the health bookkeeping and rethrows it", async () => {
    vi.useFakeTimers();
    const { deps, run } = setup(new Promise<void>(() => undefined));
    const assertion = expect(run).rejects.toThrow("after 12000ms");
    await vi.advanceTimersByTimeAsync(12_000);
    await assertion;
    expect(deps.handleSubmitError).toHaveBeenCalledTimes(1);
    expect(deps.handleSubmitError.mock.calls[0]?.[0]).toBeInstanceOf(TimeoutError);
    expect(deps.markSimulationReady).not.toHaveBeenCalled();
  });
});
