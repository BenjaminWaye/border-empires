import type { Scene, Texture } from "three";
import { createOpenArtilleryOverlay } from "./client-siege-models/open-artillery-overlay.js";

export type SiegeMachineOverlay = {
  readonly clear: () => void;
  readonly addInstance: (worldX: number, worldZ: number, surfaceY: number, wx: number, wy: number, facingRad?: number, frozen?: boolean) => void;
  readonly commit: () => void;
  readonly tick: (nowMs: number) => void;
  readonly dispose: () => void;
};

// A ground-built gun and open recoil cradle between two low armoured wings.
// The architecture turns with the artillery, keeping the recoil beds aligned;
// the marble foundation stays planted. Only the small rear targeting head spins.
export const createSiegeMachineOverlay = (scene: Scene, maxTiles: number, envMap?: Texture): SiegeMachineOverlay => {
  const model = createOpenArtilleryOverlay(scene, maxTiles, "battery", envMap);
  const machines: { index: number; phase: number; frozen: boolean }[] = [];
  return {
    clear: () => { model.clear(); machines.length = 0; },
    addInstance: (x, z, y, wx, wy, facing = 0, frozen = false) => {
      const hash = ((wx * 73856093) ^ (wy * 19349663)) >>> 0;
      const yaw = facing + ((hash % 49) - 24) * 0.0065;
      const index = model.add(x, y, z, yaw, frozen);
      if (index >= 0) machines.push({ index, phase: (hash % 1000) / 1000 * Math.PI * 2, frozen });
    },
    commit: model.commit,
    tick: now => {
      for (const machine of machines) if (!machine.frozen) model.sensor(machine.index, machine.phase + now * 0.0009);
      model.commit();
    },
    dispose: () => { model.dispose(); machines.length = 0; }
  };
};
