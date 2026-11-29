import { describe, expect, it } from "vitest";

import { ClientMessageSchema } from "../messages/messages.js";
import { AI_ENVOY_MAX_SHOWN, aiEnvoyAlreadyShown, aiEnvoyNoble, withAiEnvoyShown } from "./ai-envoy.js";

describe("AI envoy records", () => {
  it("remembers an envoy for one Sector Contest only", () => {
    const record = withAiEnvoyShown(undefined, "s1", "ai-3");
    const stored = { aiEnvoyShownIds: record.ids, aiEnvoyShownSeasonId: record.seasonId };
    expect(aiEnvoyAlreadyShown(stored, "s1", "ai-3")).toBe(true);
    expect(aiEnvoyAlreadyShown(stored, "s1", "ai-4")).toBe(false);
    expect(aiEnvoyAlreadyShown(stored, "s2", "ai-3")).toBe(false);
    expect(withAiEnvoyShown(stored, "s2", "ai-4").ids).toEqual(["ai-4"]);
  });

  it("is bounded: past the cap the oldest envoy is dropped and counted", () => {
    let stored = { aiEnvoyShownIds: [] as string[], aiEnvoyShownSeasonId: "s1" };
    let evicted = 0;
    for (let index = 1; index <= AI_ENVOY_MAX_SHOWN + 2; index += 1) {
      const next = withAiEnvoyShown(stored, "s1", `ai-${index}`);
      evicted += next.evicted;
      stored = { aiEnvoyShownIds: next.ids, aiEnvoyShownSeasonId: next.seasonId };
    }
    expect(stored.aiEnvoyShownIds).toHaveLength(AI_ENVOY_MAX_SHOWN);
    expect(evicted).toBe(2);
    expect(stored.aiEnvoyShownIds[0]).toBe("ai-3");
  });

  it("never lists one House twice", () => {
    const once = withAiEnvoyShown({ aiEnvoyShownIds: ["ai-1", "ai-2"], aiEnvoyShownSeasonId: "s1" }, "s1", "ai-1");
    expect(once.ids).toEqual(["ai-2", "ai-1"]);
  });
});

describe("aiEnvoyNoble", () => {
  it("names the House's head from its old given name and the House surname", () => {
    expect(aiEnvoyNoble("ai-2", "House Cinderfell")).toEqual({ name: "Sigrid Cinderfell", title: "Head of House Cinderfell" });
  });

  it("is stable for ids past the old name list", () => {
    expect(aiEnvoyNoble("ai-77", "House Brassmoor IV")).toEqual(aiEnvoyNoble("ai-77", "House Brassmoor IV"));
    expect(aiEnvoyNoble("ai-77", "House Brassmoor IV").title).toBe("Head of House Brassmoor IV");
  });
});

describe("envoy client messages", () => {
  it("parses a request and an answer, and rejects an unknown answer", () => {
    expect(ClientMessageSchema.safeParse({ type: "AI_ENVOY_REQUEST", targetPlayerId: "ai-1", x: 3, y: 4 }).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-1", answer: "REFUSED" }).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-1", answer: "MAYBE" }).success).toBe(false);
  });
});
