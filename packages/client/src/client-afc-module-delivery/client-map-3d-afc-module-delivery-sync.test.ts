import { afterEach, describe, expect, it, vi } from "vitest";
import { AFC_MODULE_TOUCHDOWN_MS } from "./client-afc-module-landing-timeline.js";
import { createAfcModuleDeliverySync } from "./client-map-3d-afc-module-delivery-sync.js";

const setup = () => {
  const state = { afcModuleDeliveryFxQueue: [{ x: 5, y: 6, techId: "trade", queuedAt: 1_000 }] };
  let socket: { x: number; y: number; z: number; yaw: number } | undefined;
  let landing: (x: number, y: number, techId: string) => boolean = () => false;
  const spawn = vi.fn();
  const sync = createAfcModuleDeliverySync(
    state,
    { attachmentFor: () => socket, setLandingCheck: (check) => { landing = check; }, settleLanded: () => undefined },
    { spawn, isLanding: () => false },
    (x, z) => ({ x: x + 100, z: z + 100 })
  );
  return { state, sync, spawn, showSocket: () => { socket = { x: 1, y: 2, z: 3, yaw: 0.5 }; }, isLanding: () => landing(5, 6, "trade") };
};
const at = (ms: number) => vi.spyOn(performance, "now").mockReturnValue(ms);

afterEach(() => vi.restoreAllMocks());

describe("AFC module delivery queue (3D)", () => {
  it("waits for the socket, then starts on the delivery's own clock", () => {
    const { state, sync, spawn, showSocket, isLanding } = setup();
    at(1_200);
    sync();
    expect(spawn).not.toHaveBeenCalled();
    expect(state.afcModuleDeliveryFxQueue).toHaveLength(1);
    expect(isLanding()).toBe(true); // so a rebuild does not draw it early
    showSocket();
    sync();
    expect(spawn).toHaveBeenCalledWith(101, 103, 2, 1_000, { techId: "trade", yaw: 0.5, worldX: 5, worldY: 6 });
    expect(state.afcModuleDeliveryFxQueue).toHaveLength(0);
  });

  it("drops a delivery that was missed instead of replaying it", () => {
    const { state, sync, spawn, showSocket, isLanding } = setup();
    showSocket();
    at(1_000 + AFC_MODULE_TOUCHDOWN_MS);
    sync();
    expect(spawn).not.toHaveBeenCalled();
    expect(state.afcModuleDeliveryFxQueue).toHaveLength(0);
    expect(isLanding()).toBe(false);
  });
});
