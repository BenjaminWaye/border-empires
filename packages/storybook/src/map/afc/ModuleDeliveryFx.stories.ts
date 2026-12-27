import type { Meta, StoryObj } from "@storybook/html-vite";
import { Scene } from "three";
import { createFabricationComplexOverlay } from "@client/client-map-3d-fabrication-complex.js";
import { createTitaniumForgeModuleOverlay } from "@client/client-map-3d-titanium-forge-module.js";
import { createRiggingWorksModuleOverlay } from "@client/client-map-3d-rigging-works-module.js";
import { createSiegeLensFoundryModuleOverlay } from "@client/client-map-3d-siege-lens-foundry-module.js";
import { createAfcModuleDeliveryFxLayer } from "@client/client-map-3d-afc-module-delivery-fx.js";
import { glintStage, createContactShadow, startUpdateLoop } from "../../fixtures/stage-lighting.js";
import { wrapWithCleanup } from "../../fixtures/three-stage.js";

// The module landing from docs/manifest-afc-module-delivery-animation-plan.md, run on the game's own FX layer
// (createAfcModuleDeliveryFxLayer), for eyeballing and tuning it outside the game.
const buildScene = (scene: Scene): (() => void)[] => {
  const cleanups: (() => void)[] = [];
  const shadow = createContactShadow(1.7);
  scene.add(shadow.mesh);
  cleanups.push(shadow.dispose);

  const afc = createFabricationComplexOverlay(scene, 1);
  const index = afc.addInstance(0, 0, 0, 5, 5);
  afc.commit();

  // A couple of already-docked modules for context, so the delivery lands
  // into a complex that already looks lived-in rather than an empty shell.
  const forge = createTitaniumForgeModuleOverlay(scene, 8);
  const rigging = createRiggingWorksModuleOverlay(scene, 8);
  const attachments = afc.moduleSocketAttachments(index);
  const forgeAttachment = attachments[0];
  const riggingAttachment = attachments[1];
  if (forgeAttachment) forge.addInstance(forgeAttachment.x, forgeAttachment.z, forgeAttachment.y, forgeAttachment.yaw, 6, 5);
  if (riggingAttachment) rigging.addInstance(riggingAttachment.x, riggingAttachment.z, riggingAttachment.y, riggingAttachment.yaw, 5, 6);
  forge.commit();
  rigging.commit();

  const deliveryFx = createAfcModuleDeliveryFxLayer(scene);
  // A Siege Lens Foundry comes down on the third socket, as in the game: the permanent copy appears at touchdown.
  const lens = createSiegeLensFoundryModuleOverlay(scene, 8);
  const socket = attachments[2];
  const landing = { techId: "siegecraft", yaw: socket?.yaw ?? 0, worldX: 5, worldY: 5 };
  const replay = (): void => {
    if (!socket) return;
    deliveryFx.clear();
    lens.clear();
    lens.commit();
    deliveryFx.spawn(socket.x, socket.z, socket.y, performance.now(), landing);
  };
  const seat = {
    seated: false,
    update: (nowMs: number): void => {
      const landed = !deliveryFx.isLanding(5, 5, landing.techId, nowMs);
      if (landed && !seat.seated && socket) {
        lens.addInstance(socket.x, socket.z, socket.y, socket.yaw, 5, 5);
        lens.commit();
      }
      seat.seated = landed;
      lens.update(nowMs);
    }
  };
  replay();

  cleanups.push(
    startUpdateLoop([afc, forge, rigging, seat, deliveryFx]),
    afc.dispose,
    forge.dispose,
    rigging.dispose,
    lens.dispose,
    deliveryFx.dispose
  );

  (scene.userData as { replayDelivery?: () => void }).replayDelivery = replay;
  return cleanups;
};

const meta: Meta = {
  title: "Map/AFC/Module Delivery FX",
  parameters: {
    docs: {
      description: {
        component:
          "The AFC module landing (docs/manifest-afc-module-delivery-animation-plan.md): after a beat for the camera, the module itself comes down in a re-entry streak, brakes over its socket and drops in with a flash, shockwave and dust. Click Replay to run it again."
      }
    }
  },
  render: () => {
    const stage = glintStage({ cameraDistance: 6.5, cameraTilt: 0.85 });
    const cleanups = buildScene(stage.scene);
    const root = wrapWithCleanup(stage, cleanups);

    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Replay delivery";
    button.style.cssText =
      "position:absolute;top:12px;left:12px;z-index:10;padding:8px 16px;border-radius:8px;border:1px solid rgba(255,214,148,0.5);background:linear-gradient(180deg,rgba(255,214,148,0.22),rgba(214,150,68,0.14));color:#ffe6b8;font:700 13px system-ui,sans-serif;cursor:pointer;";
    button.addEventListener("click", () => {
      (stage.scene.userData as { replayDelivery?: () => void }).replayDelivery?.();
    });
    root.style.position = "relative";
    root.appendChild(button);
    return root;
  }
};

export default meta;
type Story = StoryObj;

export const Delivery: Story = {};
