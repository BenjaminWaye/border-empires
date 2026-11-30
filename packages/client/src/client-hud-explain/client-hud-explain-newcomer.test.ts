// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { firstSightExplainEligible, resetFirstSightNewcomerForTests } from "./client-hud-explain-newcomer.js";
import { resetGuideStorageMemoryForTests, setGuideStatus } from "../client-tutorial-guide/tutorial-guide-storage.js";
import { markOnboardingChecklistCompleted } from "../client-onboarding-checklist/client-onboarding-checklist-storage.js";

const EMAIL = "new@example.com";

beforeEach(() => {
  localStorage.clear();
  resetGuideStorageMemoryForTests();
  resetFirstSightNewcomerForTests();
});

// Every player gets the guide each season, so the guide alone can't tell a newcomer from a veteran.
describe("who gets explanations on first sight", () => {
  it("a newcomer while the guide runs, across reloads, even after finishing the foothold chapter", () => {
    setGuideStatus("active", EMAIL);
    expect(firstSightExplainEligible(EMAIL)).toBe(true);
    markOnboardingChecklistCompleted(EMAIL);
    resetFirstSightNewcomerForTests(); // a reload
    expect(firstSightExplainEligible(EMAIL)).toBe(true);
  });

  it("never a veteran, whose guide restarts with the season", () => {
    markOnboardingChecklistCompleted(EMAIL);
    setGuideStatus("active", EMAIL);
    expect(firstSightExplainEligible(EMAIL)).toBe(false);
  });

  it("stops when the guide is finished or skipped, and stays stopped next season", () => {
    setGuideStatus("active", EMAIL);
    expect(firstSightExplainEligible(EMAIL)).toBe(true);
    markOnboardingChecklistCompleted(EMAIL);
    setGuideStatus("done", EMAIL);
    expect(firstSightExplainEligible(EMAIL)).toBe(false);
    setGuideStatus("active", EMAIL);
    resetFirstSightNewcomerForTests();
    expect(firstSightExplainEligible(EMAIL)).toBe(false);
  });

  it("is decided per account", () => {
    setGuideStatus("active", EMAIL);
    markOnboardingChecklistCompleted("vet@example.com");
    setGuideStatus("active", "vet@example.com");
    expect(firstSightExplainEligible(EMAIL)).toBe(true);
    expect(firstSightExplainEligible("vet@example.com")).toBe(false);
  });
});
