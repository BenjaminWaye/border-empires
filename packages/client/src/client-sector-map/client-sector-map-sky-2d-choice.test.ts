// @vitest-environment happy-dom
// Review 2026-12-05: the Sector Map started WebGL even for a player who chose the 2D renderer
// (?renderer=2d), often because WebGL crashes their device.
import { describe, expect, it, vi } from "vitest";

vi.mock("../client-renderer-mode.js", () => ({ prefers2DRendererMode: true }));
const createSectorMapSky3d = vi.fn(() => undefined);
vi.mock("./client-sector-map-sky-3d.js", () => ({ createSectorMapSky3d }));

const { bindSectorMap, sectorMapHtml } = await import("./client-sector-map-html.js");

describe("the player's renderer choice", () => {
  it("never starts the 3D sky when the player chose the 2D renderer", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const layer = { rows: [], selectedKey: "", canFund: false, fundProminent: false };
    host.innerHTML = sectorMapHtml({ ...layer, cardHtml: "" });
    bindSectorMap(host, { layer, onSelect: vi.fn(), storage: undefined });
    expect(createSectorMapSky3d).not.toHaveBeenCalled();
  });
});
