import type { AfcModuleDeliveryFxLayer } from "../client-map-3d-afc-module-delivery-fx.js";
import type { AfcOverlayGroup } from "../client-map-3d-afc-module-family.js";
import { isAfcModuleLanding, type AfcModuleDeliveryFxEntry } from "./client-afc-module-delivery-detect.js";
import { AFC_MODULE_TOUCHDOWN_MS } from "./client-afc-module-landing-timeline.js";

/**
 * Hands queued module deliveries to the 3D landing sequence, and keeps each module's permanent model off its socket
 * until it is down. The returned function runs once per frame, after any terrain rebuild.
 */
export const createAfcModuleDeliverySync = (
  state: { afcModuleDeliveryFxQueue: AfcModuleDeliveryFxEntry[] },
  afcOverlayGroup: Pick<AfcOverlayGroup, "attachmentFor" | "setLandingCheck" | "settleLanded">,
  fx: Pick<AfcModuleDeliveryFxLayer, "spawn" | "isLanding">,
  toLocal: (sceneX: number, sceneZ: number) => { readonly x: number; readonly z: number }
): (() => void) => {
  afcOverlayGroup.setLandingCheck((x, y, techId) => {
    const nowMs = performance.now();
    return isAfcModuleLanding(state.afcModuleDeliveryFxQueue, x, y, techId, nowMs) || fx.isLanding(x, y, techId, nowMs);
  });
  return () => {
    if (state.afcModuleDeliveryFxQueue.length > 0) {
      const nowMs = performance.now();
      const waiting: AfcModuleDeliveryFxEntry[] = [];
      for (const delivery of state.afcModuleDeliveryFxQueue) {
        if (nowMs - delivery.queuedAt >= AFC_MODULE_TOUCHDOWN_MS) continue; // missed (2D, hidden tab): it is simply there now
        const attachment = afcOverlayGroup.attachmentFor(delivery.x, delivery.y, delivery.techId);
        if (!attachment) {
          // The socket is known once the terrain around the AFC is rebuilt, which can be after the camera gets there.
          waiting.push(delivery);
          continue;
        }
        const socket = toLocal(attachment.x, attachment.z);
        fx.spawn(socket.x, socket.z, attachment.y, delivery.queuedAt, { techId: delivery.techId, yaw: attachment.yaw, worldX: delivery.x, worldY: delivery.y });
      }
      state.afcModuleDeliveryFxQueue = waiting;
    }
    afcOverlayGroup.settleLanded();
  };
};
