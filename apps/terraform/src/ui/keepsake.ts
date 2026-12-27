const WIDE = 640;
const TALL = 480;
const FOOT = 76;

const load = (source: string): Promise<HTMLImageElement> => new Promise((done, fail) => { const image = new Image(); image.onload = () => done(image); image.onerror = fail; image.src = source; });

/** The same ground on the first day and the last, on one picture to keep. */
export const keepsake = async (before: string | undefined, after: string, title: string, note: string): Promise<string> => {
  const frames = [...(before ? [{ source: before, name: "Day 1" }] : []), { source: after, name: "Last day" }];
  const images = await Promise.all(frames.map(({ source }) => load(source)));
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: WIDE * frames.length, height: TALL + FOOT });
  const pen = canvas.getContext("2d");
  if (!pen) return after;
  pen.fillStyle = "#2a1712";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  images.forEach((image, i) => {
    pen.drawImage(image, i * WIDE, 0, WIDE, TALL);
    pen.font = "600 26px system-ui, sans-serif";
    pen.lineWidth = 5;
    pen.strokeStyle = "#1c0f0bcc";
    pen.strokeText(frames[i]?.name ?? "", i * WIDE + 20, 42);
    pen.fillStyle = "#ffffff";
    pen.fillText(frames[i]?.name ?? "", i * WIDE + 20, 42);
  });
  pen.fillStyle = "#ffffff";
  pen.font = "600 24px system-ui, sans-serif";
  pen.fillText(title, 20, TALL + 32);
  pen.fillStyle = "#e6c4b2";
  pen.font = "20px system-ui, sans-serif";
  pen.fillText(note, 20, TALL + 60);
  return canvas.toDataURL("image/jpeg", 0.88);
};

const KEY = "terraform-prototype-gallery";
const KEPT = 6;
/** The last few planets this browser has finished, newest first. */
export const gallery = (): readonly string[] => { try { const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(kept) ? kept.filter((entry): entry is string => typeof entry === "string") : []; } catch { return []; } };
/** `over` replaces the newest picture, for a planet that was built on after its contest. */
let keptAt = -Infinity;
/** Whether a picture was hung up a moment ago, so the title screen can show it off first. */
export const justKept = (): boolean => performance.now() - keptAt < 15000;
export const hangUp = (image: string, over = false): void => {
  keptAt = performance.now();
  // A full store gives up its oldest pictures first.
  for (let keep = KEPT; keep > 0; keep -= 1) { try { localStorage.setItem(KEY, JSON.stringify([image, ...gallery().slice(over ? 1 : 0)].slice(0, keep))); return; } catch { /* Try again with fewer. */ } }
};
