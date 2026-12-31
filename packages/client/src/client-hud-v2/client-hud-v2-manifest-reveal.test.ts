// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "./client-hud-v2-context.js";
import { manifestClick, revealPickedCard } from "./client-hud-v2-manifest-click.js";

// Playtest Run 6: on a very short screen the picked item's card sits below the tree, so a pick changed nothing in view.
const setUp = (scrollHeight: number, clientHeight: number, overflowY: string) => {
  document.body.innerHTML = `<div id="v2s-body" style="overflow-y:${overflowY}"><div id="v2m-scroll"></div><div id="v2m-detail"></div></div>`;
  const body = document.getElementById("v2s-body")!;
  Object.defineProperty(body, "scrollHeight", { value: scrollHeight });
  Object.defineProperty(body, "clientHeight", { value: clientHeight });
  const detail = document.getElementById("v2m-detail")!;
  const scrolled = vi.fn();
  detail.scrollIntoView = scrolled;
  return scrolled;
};

afterEach(() => { document.body.innerHTML = ""; });

describe("picking a Manifest item", () => {
  it("brings its card into view when the body scrolls", () => {
    const scrolled = setUp(700, 196, "auto");
    revealPickedCard();
    expect(scrolled).toHaveBeenCalledWith({ block: "start" });
  });

  it("leaves the view alone when everything fits or the body doesn't scroll", () => {
    const fits = setUp(196, 196, "auto");
    revealPickedCard();
    expect(fits).not.toHaveBeenCalled();
    const fixed = setUp(700, 196, "visible");
    revealPickedCard();
    expect(fixed).not.toHaveBeenCalled();
  });
});

describe("the branch buttons above the tree", () => {
  it("open a folded branch and bring it into view", () => {
    document.body.innerHTML = `<button data-v2-manifest-jump="war"></button><button data-v2-manifest-lane="war"></button>`;
    const scrolled = vi.fn();
    document.querySelector("[data-v2-manifest-lane]")!.scrollIntoView = scrolled;
    screen.manifestClosedLanes.add("war");
    const rerender = vi.fn();
    expect(manifestClick({} as never, document.querySelector("[data-v2-manifest-jump]")!, rerender, () => undefined)).toBe(true);
    expect(rerender).toHaveBeenCalledTimes(1);
    expect(screen.manifestClosedLanes.has("war")).toBe(false);
    expect(scrolled).toHaveBeenCalledWith({ block: "start", inline: "start" });
  });
});
