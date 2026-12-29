// @vitest-environment happy-dom
// Owner 2026-12-29: "Since you last looked gained 23 tiles lost 27 tiles that should all be clickable".
import type { PersonalActivityCard, PersonalActivityTimeline } from "@border-empires/game-domain";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { chronicleHtml } from "./client-hud-v2-chronicle.js";
import { chronicleHeadlineClick, headlineLineHtml } from "./client-hud-v2-chronicle-headline-figures.js";
import { CHRONICLE_SHOWING_BAR_HTML } from "./client-hud-v2-chronicle-show.js";
import { chronicleViewerClick, forgetChronicleStop, syncChronicleViewer } from "./client-hud-v2-chronicle-viewer.js";
import { screen } from "./client-hud-v2-context.js";
import { chronicleRowShowClick } from "./client-hud-v2-chronicle-show.js";

const flip = (id: string, at: number, direction: "GAINED" | "LOST", tileCount: number, x: number): PersonalActivityCard =>
  ({ kind: "TERRITORY_FLIP_GROUP", id, occurredAt: at, direction, counterpartyPlayerId: direction === "LOST" ? "konrad" : undefined, tileCount, x, y: 7 });

const timeline = (): PersonalActivityTimeline => ({
  playerId: "me", from: 0, to: 1_000,
  summary: { tilesClaimed: 23, tilesLost: 27, waystationsActivated: 0, townsCaptured: 0, townsLost: 0, buildingsCompleted: 0 },
  goldPlundered: 0, goldRaidedFromYou: 0, manpowerSpentAttacking: 0, truncated: false,
  cards: [flip("g1", 600, "GAINED", 20, 10), flip("l1", 610, "LOST", 15, 20), flip("g2", 620, "GAINED", 3, 30), flip("l2", 630, "LOST", 12, 40), flip("old", 400, "LOST", 9, 50)]
});

const setUp = (phone: boolean, respawn?: { at: number; reasonCode: string; spawnTileKey: string }) => {
  const state = createInitialState();
  if (phone) document.body.classList.add("hud-v2-compact");
  document.body.innerHTML = `<aside id="v2c-drawer"></aside>${CHRONICLE_SHOWING_BAR_HTML}`;
  const draw = (): void => {
    document.getElementById("v2c-drawer")!.innerHTML = chronicleHtml({
      me: "me", timeline: timeline(), loading: false, error: undefined, rivalFilter: screen.chronicleRival, selectedId: screen.chronicleSelectedId,
      nameOf: () => "Konrad", colorOf: () => undefined, nowMs: 1_000, awaySince: 500, respawn
    } as unknown as Parameters<typeof chronicleHtml>[0]);
    syncChronicleViewer();
  };
  draw();
  const deps = { state, wrapX: (x: number) => x, wrapY: (y: number) => y, requestViewRefresh: vi.fn(), renderHud: vi.fn() };
  const figure = (text: string): HTMLElement => Array.from(document.querySelectorAll<HTMLElement>(".v2c-headline-fig")).find((el) => el.textContent === text)!;
  // As screenClick does it: an arrow's press comes back in here as a tap on the row's own Show (review of PR 3418).
  const press = (el: Element): void => {
    if (chronicleViewerClick(el, { press: (stop) => press(stop), back: vi.fn(), close: vi.fn() })) return;
    expect(chronicleHeadlineClick(deps as never, el, draw) || chronicleRowShowClick(deps as never, el, draw)).toBe(true);
    syncChronicleViewer();
  };
  return { state, figure, press };
};

afterEach(() => {
  forgetChronicleStop();
  screen.chronicleRival = "";
  screen.chronicleSelectedId = undefined;
  document.body.className = "";
  document.body.innerHTML = "";
});

describe("Since you last looked: figures", () => {
  it("are buttons that show where it happened, and the phone's arrows keep to that figure's events", () => {
    const { state, figure, press } = setUp(true);
    press(figure("27 tiles"));
    expect(state.camX).toBe(40);
    expect(document.querySelector(".v2c-showing-pos")?.textContent).toBe("1 of 2");
    press(document.querySelector("[data-v2-chronicle-step='1']")!);
    expect(document.querySelector(".v2c-showing-pos")?.textContent).toBe("2 of 2");
    press(figure("23 tiles"));
    expect(state.camX).toBe(30);
    expect(document.querySelector(".v2c-showing-pos")?.textContent).toBe("1 of 2");
  });

  it("go to the next place on each press where the list stays open", () => {
    const { state, figure, press } = setUp(false);
    const seen = [1, 2, 3].map(() => {
      press(figure("27 tiles"));
      return state.camX;
    });
    expect(seen).toEqual([40, 20, 40]);
    expect(document.querySelector(".v2c-row-sel .v2c-where")?.textContent).toBe("(40, 7)");
  });

  it("take off a House filter that hides their rows", () => {
    screen.chronicleRival = "konrad";
    const { state, figure, press } = setUp(true);
    press(figure("23 tiles"));
    expect(screen.chronicleRival).toBe("");
    expect(state.camX).toBe(30);
  });

  it("show the new start", () => {
    const { state, figure, press } = setUp(true, { at: 700, reasonCode: "eliminated", spawnTileKey: "12,40" });
    press(figure("new start at (12, 40)"));
    expect([state.camX, state.camY]).toEqual([12, 40]);
  });

  it("stay plain text when no listed event is behind them", () => {
    expect(headlineLineHtml([{ text: "Lost " }, { text: "27 tiles", figure: "lost" }, { text: "." }], { gained: ["g1"] })).toBe("Lost 27 tiles.");
  });
});
