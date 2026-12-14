// The recorder's two story jobs (record.mjs calls both every tick):
//
//   shootFronts   one zoomed-in frame at each busy place ("front"), so the
//                 place a story names has its own timelapse of the day;
//   closeStoryDay once the day closes at 07:00 Stockholm, saves the daily
//                 update (story.json) into the closed day and films a push-in
//                 at each place it names, in its order.
import { appendFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { locatedEvents, offPoles, pushInZooms, shotId } from "./clip-plan.mjs";
import { readFronts, readStory } from "./day-folder.mjs";
import { frontFor, planFronts, shiftDate, storyBeats, storyTitle } from "./story-plan.mjs";

const timeStamp = (ms) => new Date(ms).toISOString().slice(11, 19).replaceAll(":", "");

/** A front frame's half-size in tiles: 540x960 CSS pixels at zoom 32 (32 pixels a tile) is about 17 by 30 tiles. */
export const FRONT_FRAME_TILES = { halfWidth: 8, halfHeight: 15 };

/** One frame at every front of the day, adding the busiest new places while there is room. */
export const shootFronts = async (camera, options, dayDir, events, log) => {
  const now = Date.now();
  const planned = planFronts(events, readFronts(dayDir), { perTick: options.frontsPerTick, maxFronts: options.maxFronts });
  for (const front of planned) {
    const dir = join(dayDir, "fronts", front.id);
    // The camera centre is fixed when the front is first filmed (off the polar mountains, the
    // place within the front's 6 tiles still in shot), so its timelapse never jumps. A front
    // saved before cameras were recorded keeps filming at its own centre, as it always did.
    const started = existsSync(join(dir, "front.json"));
    const camAt = front.camera ?? (started ? { x: front.x, y: front.y } : offPoles(front, { zoom: options.frontZoom, viewHeight: options.viewport?.height, keep: 8 }));
    if (!started) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "front.json"), JSON.stringify({ ...front, camera: camAt, firstAt: now }));
      log(`new front at ${front.x},${front.y}${camAt.y === front.y ? "" : ` (camera at ${camAt.x},${camAt.y}, off the pole)`}`);
    }
    const file = join(dir, `${timeStamp(now)}.jpg`);
    await camera.shoot({ x: camAt.x, y: camAt.y, zoom: options.frontZoom, file });
    // Which towns, buildings and resources are in frame, and whose: the builder plays a front where none changed hands or went up at double speed.
    const valuables = await camera.valuables?.({ x: camAt.x, y: camAt.y, ...FRONT_FRAME_TILES });
    appendFileSync(join(dir, "frames.jsonl"), `${JSON.stringify({ file, at: now, reveal: camera.reveal, ...(Array.isArray(valuables) ? { valuables } : {}) })}\n`);
  }
};

/**
 * Deletes the per-place frames of days more than `keepDays` before `today`
 * (about 0.5 GB a day): the clips and wide frames stay. Returns what it deleted.
 */
export const pruneFronts = (out, today, keepDays) => {
  const oldest = shiftDate(today, -keepDays);
  const pruned = [];
  for (const day of existsSync(out) ? readdirSync(out) : []) {
    const fronts = join(out, day, "fronts");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= oldest || !existsSync(fronts)) continue;
    rmSync(fronts, { recursive: true, force: true });
    pruned.push(fronts);
  }
  return pruned;
};

/** /sector/board on the activity feed's host: the contest's number, start and standings. */
export const boardUrlFor = (activityUrl) => new URL("/sector/board", activityUrl).href;

const readBoard = async (options, log) => {
  if (options.activityFile) return undefined;
  try {
    const response = await fetch(options.boardUrl, { signal: AbortSignal.timeout(20_000) });
    const board = await response.json();
    // Like the Discord summary, only a running contest titles the day.
    return response.ok && board?.ok && board.status === "active" ? { sectorNumber: board.sectorNumber, startedAt: board.startedAt, status: board.status, standings: (board.standings ?? []).slice(0, 5) } : undefined;
  } catch (error) {
    log(`sector board unavailable: ${error.message}`);
    return undefined;
  }
};

/**
 * Closes `dayDir` (the story day that ended at 07:00) once: films a push-in
 * at each place the update names, then writes story.json last, so a crash
 * mid-way films it again on the next tick rather than leaving it half done.
 * Where a front covers the place, the push-in ends on that front's centre
 * and zoom, so the clip cuts straight into the front's own timelapse.
 */
export const closeStoryDay = async (camera, options, dayDir, activity, log) => {
  if (!existsSync(dayDir) || readStory(dayDir)) return false;
  const closedAt = Date.now();
  // A close that crashed part-way left shots that a reordered feed would not overwrite.
  rmSync(join(dayDir, "story-shots"), { recursive: true, force: true });
  const board = await readBoard(options, log);
  const fallback = locatedEvents({ ...activity, dailyStory: [] });
  const beats = storyBeats(activity?.dailyStory ?? [], fallback, { maxShots: options.maxStoryShots });
  const fronts = readFronts(dayDir);
  for (const beat of beats.filter((entry) => entry.film)) {
    const front = frontFor(beat.event, fronts);
    // Into a front, the push-in ends where its frames are centred, so it cuts straight into its timelapse.
    const target = front ? (front.camera ?? { x: front.x, y: front.y }) : { x: beat.event.x, y: beat.event.y };
    const zooms = pushInZooms({ from: options.pushFrom, to: front ? options.frontZoom : options.pushTo, steps: options.pushSteps });
    const shotDir = join(dayDir, "story-shots", `${String(beat.order).padStart(2, "0")}-${shotId(beat.event)}`);
    mkdirSync(shotDir, { recursive: true });
    const files = [];
    for (const [index, zoom] of zooms.entries()) {
      const file = join(shotDir, `${String(index).padStart(2, "0")}.png`);
      // The first step moves the camera across the map and needs the full settle; later steps only zoom.
      await camera.shoot({ ...target, zoom, file, ...(index > 0 ? { settleMs: Math.round(options.settleMs / 2) } : {}) });
      files.push(file);
    }
    writeFileSync(join(shotDir, "shot.json"), JSON.stringify({ event: beat.event, order: beat.order, zooms, files, ...(front ? { frontId: front.id } : {}), at: Date.now(), reveal: camera.reveal }, null, 2));
    log(`story shot ${beat.event.kind} at ${target.x},${target.y}${front ? ` (front ${front.id}, ${front.frames.length} frames)` : ""}: ${beat.event.headline}`);
  }
  const story = {
    closedAt,
    generatedAt: activity?.generatedAt,
    // Day N as the update counts it: from when the feed was generated.
    title: storyTitle({ board, closedAt: Date.parse(activity?.generatedAt ?? "") || closedAt }),
    // The update's own stories; filler shots on a quiet day are not stories.
    dailyStory: beats.filter((beat) => !beat.fallback).map((beat) => beat.event),
    ...(board ? { board } : {})
  };
  writeFileSync(join(dayDir, "story.json"), JSON.stringify(story, null, 2));
  log(`closed ${dayDir}: ${story.title ?? "no Sector title"}, ${beats.length} stories, ${beats.filter((beat) => beat.film).length} filmed`);
  return true;
};
