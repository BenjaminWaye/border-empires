// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { revealPickedCard } from "./client-hud-v2-manifest-click.js";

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
