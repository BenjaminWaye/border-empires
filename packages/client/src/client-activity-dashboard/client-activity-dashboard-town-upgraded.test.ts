// Playtest Run 7: a town tier upgrade left no line a player could see; the Chronicle now has one.
import type { PersonalActivityCard } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { activityCardText } from "./client-activity-dashboard-format.js";
import { activityCardTone } from "./client-activity-dashboard-tone.js";

const unnamed: PersonalActivityCard = { kind: "TOWN_UPGRADED", id: "town-upgraded:c1", occurredAt: 1, x: 3, y: 4, townTier: "METROPOLIS", goldCost: 120 };
const card: PersonalActivityCard = { ...unnamed, townName: "Aelwatch" };

describe("TOWN_UPGRADED Chronicle card", () => {
  it("names the town, its new tier by display label and the coin paid", () => {
    expect(activityCardText(card, "me", () => undefined)).toBe("Aelwatch upgraded to Monumental City · 120 coin");
    expect(activityCardText(unnamed, "me", () => undefined)).toBe("Your town upgraded to Monumental City · 120 coin");
  });

  it("reads as a gain", () => {
    expect(activityCardTone(card, "me")).toBe("gain");
  });
});
