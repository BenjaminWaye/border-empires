import type { Tile } from "./client-types.js";
export { afcArmTapMenuOptions, landmarkFootprintTapTarget } from "./client-afc-footprint-tap/client-afc-footprint-tap.js";

type AfcClientCommand =
  | { type: "REDEPLOY_AFC_MODULE"; x: number; y: number; techId: string }
  | { type: "BUILD_AFC"; x: number; y: number };

export const handleAfcTileAction = (input: {
  actionId: string;
  selected: Tile;
  sendGameMessage: (command: AfcClientCommand) => boolean;
  hideMenu: () => void;
  /** Starts placement at the selected tile: a paid AFC ("AFC") or Orbital Drop Clearance's free one ("AFC_CALL_DOWN"). */
  armAfcLanding: (structureType: "AFC" | "AFC_CALL_DOWN") => void;
}): boolean => {
  if (input.actionId.startsWith("redeploy_afc_module:")) {
    const techId = input.actionId.slice("redeploy_afc_module:".length);
    if (techId) input.sendGameMessage({ type: "REDEPLOY_AFC_MODULE", x: input.selected.x, y: input.selected.y, techId });
    input.hideMenu();
    return true;
  }
  if (input.actionId !== "build_afc" && input.actionId !== "call_down_afc") return false;
  input.armAfcLanding(input.actionId === "call_down_afc" ? "AFC_CALL_DOWN" : "AFC");
  input.hideMenu();
  return true;
};
