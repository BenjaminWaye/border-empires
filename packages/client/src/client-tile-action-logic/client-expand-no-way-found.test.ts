// Regression (fast playtest run 12, pt-warlord): a found Waystation's panel had no Expand To and no reason, as when the
// route search gives up before it reaches the tile.
import { expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

const plan = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../client-waypoint-planner/client-waypoint-planner.js", async (original) => ({ ...(await original<object>()), planWaypoint: () => plan.value }));
const { NO_WAY_BY_LAND, NO_WAY_FOUND, expandToAction } = await import("./client-tile-action-neutral.js");

const row = () => expandToAction(createInitialState(), { x: 9, y: 9, terrain: "LAND", fogged: true } as Tile, { pickOriginForTarget: () => undefined, keyFor: (x, y) => `${x},${y}` });

it("says no way was found when the search gave up", () => {
  plan.value = { reachable: false, blockReason: "NO_PATH", searchCapped: true, steps: [] };
  expect(row()).toMatchObject({ label: "Expand To", disabled: true, disabledReason: NO_WAY_FOUND });
  plan.value = { reachable: false, blockReason: "NO_PATH", steps: [] };
  expect(row()).toMatchObject({ disabledReason: NO_WAY_BY_LAND });
});
