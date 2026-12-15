import { afterEach, describe, expect, it, vi } from "vitest";

import { TimeoutError } from "../promise-timeout.js";
import { submitWithGrace } from "./sim-submit-grace.js";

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
