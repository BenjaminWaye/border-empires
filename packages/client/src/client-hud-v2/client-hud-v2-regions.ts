// The HUD shell's regions and the last HTML written into each, split out of client-hud-v2.ts.
//
// A region that repaints every second (the tracker's Flags row carries a countdown) would replace the
// button under a press before it is released, and the click never fires (playtest 2026-12-26: the Flags row
// was "fiddly to tap"). So while a press is down inside a region, its new HTML waits, and is written once the
// press is over and its click has run.

export type Region = "bar" | "nav" | "season" | "rivals" | "tracker" | "orb-slot" | "overlays";

const written = new Map<Region, string>();
const pending = new Map<Region, string>();
let pressedRegion: Region | undefined;

const regionEl = (region: Region): HTMLElement | null => document.getElementById(`hud-v2-${region}`);

const write = (region: Region, html: string): void => {
  if (written.get(region) === html) return;
  const el = regionEl(region);
  if (!el) return;
  el.innerHTML = html;
  written.set(region, html);
};

export const writeRegion = (region: Region, html: string): void => {
  if (pressedRegion === region) {
    pending.set(region, html);
    return;
  }
  pending.delete(region);
  write(region, html);
};

export const writtenRegion = (region: Region): string => written.get(region) ?? "";

const flushAfterPress = (): void => {
  const region = pressedRegion;
  pressedRegion = undefined;
  if (!region) return;
  // After the click this release produces, which fires right after pointerup.
  setTimeout(() => {
    const html = pending.get(region);
    if (html === undefined || pressedRegion === region) return;
    pending.delete(region);
    write(region, html);
  }, 0);
};

/** Holds `region`'s repaints while a press is down inside it. Call once the shell is in the page. */
export const holdRegionDuringPress = (region: Region): void => {
  regionEl(region)?.addEventListener("pointerdown", () => { pressedRegion = region; }, true);
  window.addEventListener("pointerup", flushAfterPress, true);
  window.addEventListener("pointercancel", flushAfterPress, true);
};
