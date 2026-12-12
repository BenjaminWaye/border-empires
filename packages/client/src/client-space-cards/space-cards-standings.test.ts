// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import type { DukeApi } from "../client-duke-panel/client-duke-api.js";
import { NOW, dukeStatus } from "../client-duke-panel/client-duke-fixtures.js";
import type { DukePoliticsView, DukeRivalView, DukeStatus } from "../client-duke-panel/client-duke-types.js";
import { mountSpaceCards } from "./space-cards.js";
import { standingRows } from "./space-cards-standings.js";

afterEach(() => {
  document.body.innerHTML = "";
});

const rival = (label: string, weight: number, isAi = false): DukeRivalView => ({ seasonId: `s-${label}`, label, weight, revoked: false, grievanceCost: 0, isAi });
const politics = (rivals: DukeRivalView[]): DukePoliticsView => ({ renown: 0, grievance: null, grievancesAgainstMe: [], writ: null, favor: { revoked: false, runawaySince: null }, lent: [], rivals });
const fifth = dukeStatus({
  meters: { domainWeight: 14, rank: 5, dukeCount: 6 },
  politics: politics([rival("Orrin", 23), rival("Vesk", 20, true), rival("Talo", 18), rival("Kade", 15), rival("Mire", 9)])
});

const mount = (status: DukeStatus): HTMLElement => {
  const screen = document.createElement("div");
  document.body.append(screen);
  const cards = mountSpaceCards(screen, { api: {} as DukeApi, refresh: async () => undefined, focusSystem: () => undefined, showGalaxy: () => undefined, now: () => NOW });
  cards.setStatus(status);
  return screen;
};

describe("Space View standings", () => {
  it("lists every Duke by Domain, with you at the rank the bar shows", () => {
    expect(standingRows(fifth).map((r) => `${r.rank} ${r.label} ${r.weight}`)).toEqual(["1 Orrin 23", "2 Vesk 20", "3 Talo 18", "4 Kade 15", "5 You 14", "6 Mire 9"]);
  });

  it("puts you first when you lead, even with no rivals yet", () => {
    expect(standingRows(dukeStatus({ meters: { domainWeight: 3, rank: 1, dukeCount: 1 } })).map((r) => r.label)).toEqual(["You"]);
  });

  it("pressing the race bar opens the standings, naming who is #1; Close hides them", () => {
    const screen = mount(fifth);
    expect(screen.querySelector("[data-sc-standings-panel]")).toBeNull();
    screen.querySelector<HTMLButtonElement>("[data-sc-standings]")!.click();
    const rows = Array.from(screen.querySelectorAll(".sc-standing"));
    expect(rows[0]?.textContent).toContain("Orrin");
    expect(rows[0]?.textContent).toContain("#1");
    expect(screen.querySelector(".sc-standing-me")?.textContent).toContain("#5");
    expect(screen.querySelector("[data-sc-standings]")?.getAttribute("aria-expanded")).toBe("true");
    screen.querySelector<HTMLButtonElement>("[data-sc-standings-close]")!.click();
    expect(screen.querySelector("[data-sc-standings-panel]")).toBeNull();
  });
});
