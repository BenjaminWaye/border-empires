// Reading a story day's folder, for the recorder and the builder. Layout:
//
//   wide/<HHMMSS>.png + wide.jsonl     the wide timelapse
//   fronts/<id>/front.json             a busy place, filmed zoomed-in all day
//   fronts/<id>/<HHMMSS>.jpg + frames.jsonl
//   story.json                         the daily update, saved when the day closed at 07:00
//   story-shots/<NN>-<id>/shot.json    a push-in at one of the update's places
//
// Paths are resolved again here: ffmpeg's concat lists read relative paths
// against the list's own folder.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { parseJsonLines } from "./clip-plan.mjs";

/** A JSON file, or undefined if it is missing or a crash left it half-written. */
export const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
};

/** Frame records from a JSON-lines file whose images still exist, oldest first. */
export const readFrames = (file) => {
  if (!existsSync(file)) return [];
  return parseJsonLines(readFileSync(file, "utf8"))
    .filter((frame) => typeof frame?.file === "string" && Number.isFinite(frame.at))
    .map((frame) => ({ ...frame, file: resolve(frame.file) }))
    .filter((frame) => existsSync(frame.file))
    .sort((a, b) => a.at - b.at);
};

export const readWideFrames = (dayDir) => readFrames(join(dayDir, "wide.jsonl"));

const subfolders = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => join(dir, entry.name)) : []);

/** The day's fronts as { id, x, y, dir, frames }. */
export const readFronts = (dayDir) =>
  subfolders(join(dayDir, "fronts")).flatMap((dir) => {
    const front = readJson(join(dir, "front.json"));
    if (!Number.isFinite(front?.x) || !Number.isFinite(front?.y) || typeof front.id !== "string") return [];
    // `camera`: where its frames are centred when that is not the front itself (off a pole).
    const camera = Number.isFinite(front.camera?.x) && Number.isFinite(front.camera?.y) ? { camera: { x: front.camera.x, y: front.camera.y } } : {};
    return [{ id: front.id, x: front.x, y: front.y, ...camera, dir, frames: readFrames(join(dir, "frames.jsonl")) }];
  });

/** The daily update saved when the day closed, or undefined if the recorder never closed it. */
export const readStory = (dayDir) => {
  const story = readJson(join(dayDir, "story.json"));
  return Array.isArray(story?.dailyStory) ? story : undefined;
};

/** The day's story push-ins in the update's order; a half-written or incomplete one is dropped. */
export const readStoryShots = (dayDir) =>
  subfolders(join(dayDir, "story-shots"))
    .map((dir) => readJson(join(dir, "shot.json")))
    .filter((shot) => shot?.event && Array.isArray(shot.files) && Array.isArray(shot.zooms) && shot.files.length >= 2)
    .map((shot) => ({ ...shot, files: shot.files.map((file) => resolve(file)) }))
    .filter((shot) => shot.files.every((file) => existsSync(file)))
    .sort((a, b) => a.order - b.order);
