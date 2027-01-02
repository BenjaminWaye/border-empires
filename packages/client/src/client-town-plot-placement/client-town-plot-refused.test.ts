// Regression (six-player playtest 2027-01-03, pt-grandparent): the server refused an Ancillary Depot, and the bar still
// said "✓ 1 queued".
import { afterEach, expect, it } from "vitest";
import { pickHintText } from "../client-hud-v2/client-hud-v2-town-plot-count.js";
import { clearTownPlotPlacement, forgetPlotOrders, setTownPlotPlacement, townPlotPlacement } from "./client-town-plot-placement.js";

afterEach(() => clearTownPlotPlacement());

it("stops counting a build the server refused, and only that one", () => {
  setTownPlotPlacement({ townKey: "5,5", actionId: "build_ancillary_depot", candidates: ["6,6"], chosenKey: "6,6", placed: 2, ordered: ["4,5", "5,4"] });
  const hint = (): string => pickHintText(townPlotPlacement()!, 1);
  forgetPlotOrders(new Set(["9,9"]));
  expect(hint()).toContain("✓ 2 queued");
  forgetPlotOrders(new Set(["5,4"]));
  expect(hint()).toContain("✓ 1 queued");
  forgetPlotOrders(new Set(["4,5"]));
  expect(hint()).not.toContain("queued");
  expect(townPlotPlacement()?.ordered).toEqual([]);
});
