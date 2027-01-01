// @vitest-environment happy-dom
// First-15 playtest round 3 (pt-warlord): a waystation's "Activate" card sat under the "Dev 0/3" tracker pill, so
// only "...tivate" showed. The card now moves below any tracker pill it would meet.
import { describe, expect, it } from "vitest";
import { toastAnchorClearOf, toastObstacleBoxes } from "./client-waystation-toast-clearance.js";

describe("toastAnchorClearOf", () => {
  const pill = { left: 10, top: 110, right: 200, bottom: 140 };

  it("moves a card that would sit under a pill down below it", () => {
    const anchor = toastAnchorClearOf(120, 150, 168, 76, [pill]);
    expect(anchor - 76).toBeGreaterThanOrEqual(pill.bottom);
  });

  it("leaves a card clear of every pill where it is", () => {
    expect(toastAnchorClearOf(400, 150, 168, 76, [pill])).toBe(150);
  });
});

// Six-player playtest 2027-01-03 (pt-warlord): the guide's card covered the Activate button, both times.
it("counts the guide's card while it shows", () => {
  document.body.innerHTML = '<div id="tutorial-guide-root"><div class="tg-card"></div></div>';
  const card = document.querySelector<HTMLElement>(".tg-card")!;
  const size = (width: number, height: number) => { card.getBoundingClientRect = () => ({ left: 6, top: 100, right: 6 + width, bottom: 100 + height, width, height }) as DOMRect; };
  size(270, 120);
  expect(toastObstacleBoxes(document, { left: 0, top: 20 })).toEqual([{ left: 6, top: 80, right: 276, bottom: 200 }]);
  size(0, 0);
  expect(toastObstacleBoxes(document, { left: 0, top: 20 })).toEqual([]);
});
