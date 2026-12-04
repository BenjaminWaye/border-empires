import { vi } from "vitest";

/** A 2D context whose text is `charPx` wide per character; every drawing call is a no-op. */
export const stubBadgeCanvasDocument = (charPx = 40): { canvases: { width: number; height: number }[] } => {
  const canvases: { width: number; height: number }[] = [];
  const gradient = { addColorStop: vi.fn() };
  vi.stubGlobal("document", {
    createElement: vi.fn(() => {
      const ctx = new Proxy({ measureText: (text: string) => ({ width: text.length * charPx }), createLinearGradient: () => gradient } as Record<string, unknown>, {
        get: (target, key: string) => (key in target ? target[key] : vi.fn()),
        set: (target, key: string, value) => { target[key] = value; return true; },
        has: () => true
      });
      const canvas = { width: 300, height: 150, getContext: vi.fn(() => ctx) };
      canvases.push(canvas);
      return canvas;
    })
  });
  return { canvases };
};
