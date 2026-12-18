import { describe, expect, it } from "vitest";

import { timeoutFallbackNextClientSeq, UINT32_MAX_CLIENT_SEQ } from "./timeout-client-seq-fallback.js";

describe("timeoutFallbackNextClientSeq", () => {
  it("seeds from Unix seconds, well above counters players reach", () => {
    expect(timeoutFallbackNextClientSeq(Date.UTC(2026, 11, 16))).toBe(Date.UTC(2026, 11, 16) / 1_000);
    expect(timeoutFallbackNextClientSeq(Date.UTC(2026, 11, 16))).toBeGreaterThan(1_000_000_000);
  });

  it("fits simulation.proto's uint32 client_seq", () => {
    expect(timeoutFallbackNextClientSeq(Date.UTC(2100, 0, 1))).toBeLessThanOrEqual(UINT32_MAX_CLIENT_SEQ);
    expect(timeoutFallbackNextClientSeq(Number.MAX_SAFE_INTEGER)).toBe(UINT32_MAX_CLIENT_SEQ);
    expect(timeoutFallbackNextClientSeq(0)).toBe(1);
  });
});
