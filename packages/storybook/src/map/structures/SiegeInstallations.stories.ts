import { SIEGE_REVIEW_KINDS } from "@client/client-siege-models/installation-art.js";
import type { Meta, StoryObj } from "@storybook/html-vite";
import { renderStructureIdentityReview } from "./town-district-identity-review.js";

// Compare production siege meshes with the refinery and weapons architecture
// that supplies their material language. The retained rig has its own hero story.
const meta: Meta = {
  title: "Map/Structures/Siege Installations",
  parameters: { layout: "fullscreen" },
  render: () => renderStructureIdentityReview([
    ...SIEGE_REVIEW_KINDS, "UMBRITE_REFINERY", "UMBRITE_WEAPONS_FACTORY"
  ], "Siege installation")
};
export default meta;
export const IdentityReview: StoryObj = {};

export const TowerReview: StoryObj = {
  render: () => renderStructureIdentityReview(["SIEGE_TOWER", "SIEGE_BATTERY"], "Siege installation")
};
