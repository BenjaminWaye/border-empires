// @vitest-environment happy-dom
// The Sector Map's polish (owner, 2026-12-05: "make this AAA, and the circles
// are not centred"): every marker is centred on its star, and a zoom glides.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLUSTER_CELL_PERCENT, projectToBox, SECTOR_MAP_RIM_PERCENT, sectorMapMarks, type SectorMapView } from "./client-sector-map-clusters.js";
import { createGlide, glideTransform, viewBetween } from "./client-sector-map-glide.js";

const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "client-sector-map.css"), "utf8");
const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
};

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("markers centred on their stars", () => {
  it("anchors each marker by its middle, where its world is drawn", () => {
    // It was translate(-50%, -22px) with the world at the top of the box: rings sat 6px above their star.
    const marker = rule(".sector-map-marker");
    expect(marker).toContain("transform: translate(-50%, -50%)");
    expect(marker).toContain("justify-content: center");
    expect(marker).toContain("height: 44px");
    expect(rule(".sector-map-ring")).toContain("top: 50%");
    expect(rule(".sector-map-marker.is-star .sector-map-world")).not.toContain("margin-top");
  });

  it("counts the here ring's border inside its 40px, so it is round the world and not 1.5px off", () => {
    const ring = rule(".sector-map-ring");
    expect(ring).toContain("box-sizing: border-box");
    expect(ring).toContain("width: 40px");
    expect(ring).toContain("margin: -20px 0 0 -20px");
  });

  it("draws a lone sector on its own star, even near the edge of its grouping cell", () => {
    // Zoomed out (grouping on), a sector just inside a cell's edge was nudged inward, off its star.
    const view: SectorMapView = { zoom: 1, x: 0, y: 0 };
    const cellUnits = CLUSTER_CELL_PERCENT / (view.zoom * SECTOR_MAP_RIM_PERCENT);
    const point = { key: "open-a", x: cellUnits * 3 + cellUnits * 0.02, y: cellUnits * 2 + cellUnits * 0.5 };
    const [mark] = sectorMapMarks([point], new Set(), view, CLUSTER_CELL_PERCENT, 800);
    expect(mark).toMatchObject({ kind: "single", key: "open-a", ...projectToBox(view, point.x, point.y) });
  });

  it("joins two lone sectors in neighbouring cells into a cluster when their stars are too close to part", () => {
    const view: SectorMapView = { zoom: 1, x: 0, y: 0 };
    const cellUnits = CLUSTER_CELL_PERCENT / (view.zoom * SECTOR_MAP_RIM_PERCENT);
    // Either side of a cell edge, a few pixels apart on an 800px box: on their stars they would overlap.
    const a = { key: "open-a", x: cellUnits * 3 - cellUnits * 0.02, y: cellUnits * 0.5 };
    const b = { key: "open-b", x: cellUnits * 3 + cellUnits * 0.02, y: cellUnits * 0.5 };
    const marks = sectorMapMarks([a, b], new Set(), view, CLUSTER_CELL_PERCENT, 800);
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ kind: "cluster", keys: ["open-a", "open-b"] });
  });
});

describe("the zoom glide", () => {
  const from: SectorMapView = { zoom: 1, x: 0, y: 0 };
  const to: SectorMapView = { zoom: 4, x: 0.3, y: -0.2 };
  const boxPx = 800;

  it("zooms geometrically and pans in step", () => {
    expect(viewBetween(from, to, 0)).toEqual(from);
    expect(viewBetween(from, to, 1)).toEqual(to);
    expect(viewBetween(from, to, 0.5).zoom).toBeCloseTo(2);
  });

  it("puts a marker drawn for the end view where the view on the way shows its star", () => {
    const shown = viewBetween(from, to, 0.4);
    const [, tx, ty, k] = /translate\((.+)px, (.+)px\) scale\((.+)\)/.exec(glideTransform(to, shown, boxPx))!.map(Number);
    for (const star of [{ x: 0.1, y: 0.1 }, { x: -0.5, y: 0.3 }, { x: 0.32, y: -0.25 }]) {
      const drawn = projectToBox(to, star.x, star.y);
      const want = projectToBox(shown, star.x, star.y);
      // About the box's centre, in pixels; projectToBox rounds its percent, so within half a pixel.
      const px = (percent: number): number => ((percent - 50) / 100) * boxPx;
      expect(Math.abs(px(drawn.left) * k! + tx! - px(want.left))).toBeLessThan(0.5);
      expect(Math.abs(px(drawn.top) * k! + ty! - px(want.top))).toBeLessThan(0.5);
    }
    expect(glideTransform(to, to, boxPx)).toBe("translate(0px, 0px) scale(1)");
  });

  it("starts where the old view was, ends with no transform, and stops when asked", () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => frames.push(callback));
    vi.spyOn(performance, "now").mockReturnValue(1000);
    const frame = document.createElement("div");
    document.body.appendChild(frame);
    const sky = vi.fn();
    const glide = createGlide(frame);
    glide.start(from, to, boxPx, sky);
    expect(frame.style.transform).toBe(glideTransform(to, from, boxPx));
    expect(sky).toHaveBeenLastCalledWith(from);
    // A frame stamped before the glide began does not step backwards.
    frames.shift()!(990);
    expect(frame.style.transform).toBe(glideTransform(to, from, boxPx));
    frames.shift()!(1000 + 10_000);
    expect(frame.style.transform).toBe("");
    expect(sky).toHaveBeenLastCalledWith(to);
    glide.start(from, to, boxPx, sky);
    glide.stop();
    expect(frame.style.transform).toBe("");
  });

  it("stops without drawing the sky once its map has been redrawn", () => {
    // Review 2026-12-05: a queued step drew its stale view into the shared sky after a re-render, which left
    // the sky behind the new markers.
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => frames.push(callback));
    vi.spyOn(performance, "now").mockReturnValue(1000);
    const frame = document.createElement("div");
    document.body.appendChild(frame);
    const sky = vi.fn();
    createGlide(frame).start(from, to, boxPx, sky);
    sky.mockClear();
    frame.remove();
    frames.shift()!(1100);
    expect(sky).not.toHaveBeenCalled();
    expect(frames).toHaveLength(0);
  });

  it("does not glide for a player who turned motion off", () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    const frame = document.createElement("div");
    const sky = vi.fn();
    createGlide(frame).start(from, to, boxPx, sky);
    expect(frame.style.transform).toBe("");
    expect(sky).not.toHaveBeenCalled();
  });
});
