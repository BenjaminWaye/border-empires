// Your own profile's way to the Court (the web shop, client-cosmetic-shop-panel.ts):
// a Count sees the title, anyone else who may claim it a "Rise to Count" button
// (client-cosmetic-shop-entry.ts). Never on a rival's profile.
import { isCount, titleClaimOpen, type TitleClaimState } from "../client-cosmetic-shop/client-cosmetic-shop-entry.js";

export type ProfileCourt = "count" | "claim";

export const profileCourtFields = (state: TitleClaimState, self: boolean, shopEnabled?: boolean): { court?: ProfileCourt } => {
  if (!self) return {};
  if (isCount(state)) return { court: "count" };
  return titleClaimOpen(state, shopEnabled) ? { court: "claim" } : {};
};

export const profileCourtHtml = (court: ProfileCourt | undefined): string => {
  if (court === "count") return `<span class="v2p-badge v2p-badge-count">Count</span>`;
  if (court === "claim") return `<button type="button" class="v2p-action v2p-court-claim" data-cosmetic-shop-open>Rise to Count</button>`;
  return "";
};
