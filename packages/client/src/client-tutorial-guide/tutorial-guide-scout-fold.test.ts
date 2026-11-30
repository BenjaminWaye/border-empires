// @vitest-environment happy-dom
// Regression (first-15 r4, pt-newcomer and pt-grandparent): the guide card folded to "?" for a scout drone's
// plan, flight and report, so it vanished on Go and on every drone report. It now stays as the player left it.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { tileKey } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { resetOnboardingChecklistOverlayForTests } from "../client-onboarding-checklist/client-onboarding-checklist-overlay.js";
import { refreshOnboardingChecklistHighlight } from "../client-onboarding-ui-gate/client-onboarding-ui-overlays.js";
import { resetGuideInputSignalsForTests } from "./tutorial-guide-input-signals.js";
import { resetGuideInputCacheForTests } from "./tutorial-guide-input.js";
import { resetGuideStorageMemoryForTests, setGuideStatus } from "./tutorial-guide-storage.js";
import { resetTutorialGuideForTests } from "./tutorial-guide.js";
import { renderGuideCompleteCard } from "./tutorial-guide-card.js";
import { GUIDE_STEPS } from "./tutorial-guide-steps.js";

const EMAIL = "new@example.com";

const playerState = () => {
  const state = createInitialState();
  state.authSessionReady = true;
  state.profileSetupRequired = false;
  state.changelog.open = false;
  state.activityDashboard.open = false;
  state.needsSeasonJoin = false;
  state.joinSeasonOverlayOpen = false;
  state.respawnOverlayOpen = false;
  state.seasonWinner = undefined;
  state.me = "p1";
  state.authEmail = EMAIL;
  state.firstChunkAt = 1;
  state.tiles.set(tileKey(0, 0), { x: 0, y: 0, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "SETTLEMENT" } } as unknown as Tile);
  state.tilesRevision += 1;
  return state;
};

const root = () => document.getElementById("tutorial-guide-root")!;
const cardEl = () => root().querySelector(".tg-card")!;
const launcher = () => root().querySelector<HTMLElement>(".tg-launcher")!;

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = "";
  document.body.className = "";
  document.head.innerHTML = "";
  resetGuideStorageMemoryForTests();
  resetGuideInputSignalsForTests();
  resetGuideInputCacheForTests();
  resetTutorialGuideForTests();
  resetOnboardingChecklistOverlayForTests();
});

const scoutHudCss = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../client-scout-drone/client-scout-drone-hud.css"), "utf8");
/** The guide's own styles are injected by the card; add the scout HUD's so the fold applies as in the game. */
const addScoutCss = (): void => {
  const style = document.createElement("style");
  style.textContent = scoutHudCss;
  document.head.appendChild(style);
};
const shown = (el: Element): string => getComputedStyle(el).display;

describe("the guide card while a scout drone is out", () => {
  it("stays open, and folds only when the player folds it", () => {
    setGuideStatus("active", EMAIL);
    const state = playerState();
    refreshOnboardingChecklistHighlight(state);
    addScoutCss();
    document.body.classList.add("scout-focus");
    expect(shown(cardEl())).not.toBe("none");
    expect(shown(launcher())).toBe("none");
    root().querySelector<HTMLElement>(".tg-collapse")!.click();
    refreshOnboardingChecklistHighlight(state);
    expect(shown(cardEl())).toBe("none");
    expect(shown(launcher())).not.toBe("none");
    launcher().click();
    refreshOnboardingChecklistHighlight(state);
    expect(shown(cardEl())).not.toBe("none");
  });

  it("shows the Guide complete card while the drone is out", () => {
    addScoutCss();
    document.body.classList.add("scout-focus");
    renderGuideCompleteCard(GUIDE_STEPS.length);
    expect(shown(root().querySelector(".tg-card-complete")!)).not.toBe("none");
  });
});
