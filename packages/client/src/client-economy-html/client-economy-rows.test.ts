// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { renderEconomyRowsHtml, type EconomyRowsInput } from "./client-economy-rows.js";

const slot = (supply: number, demand: number, sources: EconomyRowsInput["slots"]["FOOD"]["sources"] = [], occupants: EconomyRowsInput["slots"]["FOOD"]["occupants"] = []) =>
  ({ supply, demand, sources, occupants });

const input = (over: Partial<EconomyRowsInput> = {}): EconomyRowsInput => ({
  focus: "ALL",
  gold: 13.4,
  coin: { earned: [{ label: "Town", amountPerMinute: 40 / 1440, count: 3, kind: "source" }], upkeep: [{ label: "Umbrite Works", amountPerMinute: 2 / 1440, count: 1, resourceKey: "UMBRITE" }], grossPerMinute: 40 / 1440, upkeepPerMinute: 0, netPerMinute: 40 / 1440, integrityPerMinute: 0 },
  slots: {
    FOOD: slot(10, 9, [{ label: "Farm", amountPerMinute: 4, count: 4 }], [{ label: "Town support", amountPerMinute: 9, count: 3 }]),
    TITANIUM: slot(2, 0),
    CRYSTAL: slot(0, 0),
    UMBRITE: slot(1, 2, [], [{ label: "Siege Battery", amountPerMinute: 2, count: 2, dormantCount: 1 }])
  },
  isRevealed: (r) => r !== "CRYSTAL",
  foodCoverage: 1,
  resourceIconHtml: () => "",
  ...over
});

const render = (i: EconomyRowsInput): HTMLElement => {
  const host = document.createElement("div");
  host.innerHTML = renderEconomyRowsHtml(i);
  return host;
};

describe("Economy rows (new HUD)", () => {
  // Regression: Crystal was missing, Integrity sat among the resources, and the cards overflowed the panel.
  it("shows one row per resource, Crystal included, and no Integrity", () => {
    const host = render(input({ isRevealed: () => true }));
    expect(Array.from(host.querySelectorAll<HTMLElement>("[data-v2e-row]")).map((r) => r.dataset.v2eRow)).toEqual(["GOLD", "FOOD", "TITANIUM", "CRYSTAL", "UMBRITE"]);
    expect(host.textContent).not.toContain("Integrity");
  });

  // Regression: an unresearched resource showed a "Not discovered" row instead of being hidden.
  it("leaves out a resource that has not been researched", () => {
    const host = render(input());
    expect(host.querySelector("[data-v2e-row='CRYSTAL']")).toBeNull();
    expect(host.textContent).not.toContain("Not discovered");
  });

  // Review: hiding an unresearched resource also hid real slots (an upgrade grant) and shortages.
  it("still shows an unresearched resource that has slots or users", () => {
    const host = render(input({ slots: { ...input().slots, CRYSTAL: slot(1, 0) } }));
    expect(host.querySelector("[data-v2e-row='CRYSTAL']")).not.toBeNull();
  });

  // 2026-11-14 playtest: Titanium said "No tiles yet" for three sessions with no hint where to find any.
  it("tells you how to get a strategic resource with no tiles, with a way to the Resources lens", () => {
    const titanium = render(input()).querySelector<HTMLElement>("[data-v2e-row='TITANIUM']")!;
    expect(titanium.textContent).toContain("Garrison a titanium deposit");
    expect(titanium.querySelector('[data-economy-lens="TITANIUM"]')?.textContent).toBe("Find on map");
    // 2026-11-18 playtest: Food's "No tiles yet" read as false beside farm tiles not yet garrisoned.
    const food = render(input({ slots: { ...input().slots, FOOD: slot(0, 0) } })).querySelector<HTMLElement>("[data-v2e-row='FOOD']")!;
    expect(food.textContent).not.toContain("No tiles yet");
    expect(food.textContent).toContain("Garrison a grain or fish site");
    expect(food.querySelector('[data-economy-lens="FOOD"]')?.textContent).toBe("Find on map");
  });

  // Fast playtest run 4 (pt-oldphone): "Find on map" closed the screen onto a map with no umbrite marked, and never said so.
  it("says when no deposit has been explored instead of offering to find it", () => {
    const titanium = render(input({ knowsDeposit: () => false })).querySelector<HTMLElement>("[data-v2e-row='TITANIUM']")!;
    expect(titanium.textContent).toContain("Garrison a titanium deposit · none explored yet");
    expect(titanium.querySelector("[data-economy-lens]")).toBeNull();
  });

  it("gives used / supply, where supply comes from and what uses it", () => {
    const food = render(input()).querySelector("[data-v2e-row='FOOD']")!;
    expect(food.textContent).toContain("9 / 10 used"); // labelled: the top bar shows the same row as "1 free" (playtest 2026-11-27)
    expect(food.textContent).toContain("1 free");
    expect(food.textContent).toContain("Farm ×4");
    expect(food.textContent).toContain("Town support ×3");
  });

  it("flags a shortfall and the dormant users it causes", () => {
    const umbrite = render(input()).querySelector("[data-v2e-row='UMBRITE']")!;
    expect(umbrite.classList.contains("v2e-short")).toBe(true);
    expect(umbrite.textContent).toContain("Short 1");
    expect(umbrite.textContent).toContain("1 dormant");
  });

  it("highlights the row for the chip that opened the panel", () => {
    expect(render(input({ focus: "TITANIUM" })).querySelector(".v2e-focus")?.getAttribute("data-v2e-row")).toBe("TITANIUM");
  });

  // Review: upkeep paid in another resource read as Coin/day.
  it("names the resource of upkeep that is not paid in coin", () => {
    expect(render(input()).querySelector("[data-v2e-row='GOLD']")?.textContent).toContain("−2.0/day Umbrite");
  });
});
