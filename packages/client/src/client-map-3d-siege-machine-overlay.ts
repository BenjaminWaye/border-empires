import type { Scene, Texture } from "three";
import { createOpenArtilleryOverlay } from "./client-siege-models/open-artillery-overlay.js";
import { siegeBatteryFirePose, siegeFireElapsedSec, type SiegeFireSource } from "./client-siege-fire-animation/siege-fire-curves.js";

export type SiegeMachineOverlay = {
  readonly clear: () => void;
  readonly addInstance: (worldX: number, worldZ: number, surfaceY: number, wx: number, wy: number, facingRad?: number, frozen?: boolean) => void;
  readonly commit: () => void;
  /** `fire` reads which batteries just fired (their aim overrides) to play the recoil. */
  readonly tick: (nowMs: number, fire?: SiegeFireSource) => void;
  readonly dispose: () => void;
};

type Machine = { readonly index: number; readonly wx: number; readonly wy: number; readonly phase: number; readonly frozen: boolean };

// A ground-built gun and open recoil cradle between two low armoured wings.
// The architecture turns with the artillery, keeping the recoil beds aligned;
// the marble foundation stays planted. Only the small rear targeting head spins,
// and a battery that fires kicks its gun back through the recoil cylinders.
export const createSiegeMachineOverlay = (scene: Scene, maxTiles: number, envMap?: Texture): SiegeMachineOverlay => {
  const model = createOpenArtilleryOverlay(scene, maxTiles, "battery", envMap);
  const machines: Machine[] = [];
  // Firing lookup by tile key: rebuilt only after a layout change, so a frame
  // touches just the batteries named in the aim overrides (the ones firing).
  const byKey = new Map<string, Machine>();
  let keyedWith: SiegeFireSource["keyFor"] | undefined;
  // Batteries mid-recoil; bounded by the instance count and emptied on clear().
  const recoiling = new Set<Machine>();
  const recoilFrame = (now: number, fire: SiegeFireSource | undefined): void => {
    const live = new Set<Machine>();
    if (fire && fire.state.siegeAimOverrides.size > 0) {
      if (keyedWith !== fire.keyFor) {
        byKey.clear(); keyedWith = fire.keyFor;
        for (const machine of machines) byKey.set(fire.keyFor(machine.wx, machine.wy), machine);
      }
      for (const key of fire.state.siegeAimOverrides.keys()) {
        const machine = byKey.get(key);
        if (!machine || machine.frozen) continue;
        const elapsed = siegeFireElapsedSec(fire, machine.wx, machine.wy, now);
        const pose = elapsed === undefined ? undefined : siegeBatteryFirePose(elapsed);
        if (!pose) continue;
        model.fire(machine.index, { slide: pose.slide, pitchKick: pose.pitchKick, charge: 0, packetPhase: 0 });
        live.add(machine); recoiling.add(machine);
      }
    }
    for (const machine of recoiling) if (!live.has(machine)) { model.fire(machine.index, undefined); recoiling.delete(machine); }
  };
  return {
    clear: () => { model.clear(); machines.length = 0; byKey.clear(); keyedWith = undefined; recoiling.clear(); },
    addInstance: (x, z, y, wx, wy, facing = 0, frozen = false) => {
      const hash = ((wx * 73856093) ^ (wy * 19349663)) >>> 0;
      const yaw = facing + ((hash % 49) - 24) * 0.0065;
      const index = model.add(x, y, z, yaw, frozen);
      if (index >= 0) machines.push({ index, wx, wy, phase: (hash % 1000) / 1000 * Math.PI * 2, frozen });
      keyedWith = undefined;
    },
    commit: model.commit,
    tick: (now, fire) => {
      for (const machine of machines) if (!machine.frozen) model.sensor(machine.index, machine.phase + now * 0.0009);
      if (recoiling.size > 0 || (fire && fire.state.siegeAimOverrides.size > 0)) recoilFrame(now, fire);
      model.commit();
    },
    dispose: () => { model.dispose(); machines.length = 0; byKey.clear(); recoiling.clear(); }
  };
};
