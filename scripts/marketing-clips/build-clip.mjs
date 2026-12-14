#!/usr/bin/env node
// Turns one story day of record.mjs captures into a 9:16 MP4 for TikTok,
// Reels and Shorts, plus the text to post under it. It tells the Sector's
// daily update for that day:
//
//   1. the timelapse of the place whose front changed most over the day,
//      titled like the update ("Sector #007 · Imperial Sector · Day 4"), then
//      the push-in that names it (a day with no front timelapse opens on the
//      wide frames instead),
//   2. for each other place the update names, most changed first, a push-in
//      captioned with its headline, then that place's own timelapse, at
//      double speed when no town, building or resource there changed hands
//      and nothing was built,
//   3. on a day whose update names fewer than 4 places, the busiest other
//      fronts filmed that day, each a timelapse of its own,
//   4. the update's stories with no place to film, on one card,
//   5. a closing card with the Sector's top 5 and the app stores.
//
//   pnpm clips:build --day .local-data/marketing-clips/2026-12-06
//
// Writes <day>/clip.mp4, <day>/caption.txt and <day>/clip.json (the track
// it plays). Music takes turns day by day (music.mjs).
// Needs ffmpeg and ffprobe on PATH (any build: captions are PNGs, not drawtext).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

import { battleCard, CARD, headlinesCard, outroCard, spanLabel, timelapseCard } from "./caption-cards.mjs";
import { sampleFrames, timelapseTiming } from "./clip-plan.mjs";
import { readFronts, readStory, readStoryShots, readWideFrames } from "./day-folder.mjs";
import { frameChange, STORE_LINKS, storyCaption, storySegments } from "./story-plan.mjs";
import { listTracks, musicArgs, pickTrack, trackName } from "./music.mjs";
import { concatList, joinArgs, listSeconds, pushInArgs, segmentArgs, segmentList } from "./ffmpeg-plan.mjs";

const DEFAULTS = {
  maxBattles: 4,
  timelapseSeconds: 12,
  frontSeconds: 4,
  headlinesSeconds: 3.5,
  // Push-in: one continuous zoom, stepSeconds per zoom step, crossfading between stills over fadeSeconds.
  stepSeconds: 0.35,
  fadeSeconds: 0.12,
  holdSeconds: 2,
  outroSeconds: 2.5,
  title: "Border Empires"
};

const usage = () => console.log(`Usage: node scripts/marketing-clips/build-clip.mjs --day <dir> [options]

  --day <dir>              A day folder written by record.mjs (required)
  --max-battles <n>        Story places to include (default ${DEFAULTS.maxBattles})
  --timelapse-seconds <n>  Target timelapse length (default ${DEFAULTS.timelapseSeconds})
  --music <dir>            Extra tracks to take turns with the game's own (default: music/ beside the day folders)
  --no-music               A silent clip
`);

const parseArgs = (argv) => {
  const options = { ...DEFAULTS };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    }
    if (arg === "--no-music") {
      options.music = false;
      continue;
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} needs a value`);
    index += 1;
    if (arg === "--day") options.day = resolve(value);
    else if (arg === "--music") options.music = resolve(value);
    else if (arg === "--max-battles" || arg === "--timelapse-seconds") {
      const number = Number(value);
      if (!(number >= 0)) throw new Error(`${arg} needs a non-negative number, got ${value}`);
      options[arg === "--max-battles" ? "maxBattles" : "timelapseSeconds"] = number;
    } else throw new Error(`Unknown option ${arg}`);
  }
  if (!options.day || !existsSync(options.day)) throw new Error("--day must name an existing day folder");
  return options;
};

const dateLabel = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const launchBrowser = () =>
  chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : { channel: "chrome" });

const ffmpeg = (args) => execFileSync("ffmpeg", args, { stdio: ["ignore", "inherit", "inherit"] });

/** A timelapse of `frames` about `targetSeconds` long, as still-list entries. */
const timelapseEntries = (frames, targetSeconds) => {
  const { frameSeconds } = timelapseTiming(frames.length, { targetSeconds });
  return sampleFrames(frames, Math.max(2, Math.round(targetSeconds / frameSeconds))).map((frame) => ({ file: frame.file, seconds: frameSeconds }));
};

// A small raw RGB render of one frame, to compare a front's first and last.
const thumbnail = (file) => execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=54:96,format=rgb24", "-f", "rawvideo", "-"], { maxBuffer: 1 << 20 });

/** front id -> how much its frame changed from first to last (frameChange). */
const frontChanges = (fronts) =>
  new Map(fronts.filter((front) => front.frames.length >= 2).map((front) => [front.id, frameChange(thumbnail(front.frames[0].file), thumbnail(front.frames.at(-1).file))]));

const videoSeconds = (file) =>
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).trim());

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  const day = basename(options.day);
  const buildDir = join(options.day, "build");
  mkdirSync(buildDir, { recursive: true });
  const wide = readWideFrames(options.day);
  // Without story.json the recorder never closed the day: the clip is the timelapse alone.
  const story = readStory(options.day);
  const shots = story ? readStoryShots(options.day).slice(0, options.maxBattles) : [];
  const fronts = readFronts(options.day);
  const change = frontChanges(fronts);
  // Extra fronts fill a closed day's update, never past --max-battles; a day never closed stays the timelapse alone.
  const plan = storySegments({ stories: story?.dailyStory ?? [], shots, fronts, change }, { minPlaces: story ? Math.min(4, options.maxBattles) : 0 });
  if (wide.length < 2 && shots.length === 0) throw new Error(`${options.day}: nothing to build (need 2+ wide frames or a story shot)`);
  const title = story?.title ?? dateLabel(day);

  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: CARD.width, height: CARD.height }, deviceScaleFactor: CARD.scale });
  const renderCard = async (html, name) => {
    const file = join(buildDir, `${name}.png`);
    await page.setContent(html);
    await page.screenshot({ path: file, omitBackground: true });
    return file;
  };

  const segments = [];
  const encode = (name, entries, overlayFile, { blend = false } = {}) => {
    const listFile = join(buildDir, `${name}.txt`);
    writeFileSync(listFile, concatList(entries));
    const out = join(buildDir, `${name}.mp4`);
    ffmpeg(segmentArgs({ listFile, overlayFile, seconds: listSeconds(entries), blend, out }));
    segments.push(out);
  };
  const backdrop = wide.at(-1)?.file ?? shots.at(-1)?.files.at(-1);

  try {
    // The wide frames show one fixed spot; they open the clip only when no place has a front timelapse.
    if (plan[0]?.opener !== true && wide.length >= 2) {
      const card = await renderCard(timelapseCard({ label: title, headline: spanLabel(wide[0].at, wide.at(-1).at) }), "card-timelapse");
      encode("01-timelapse", timelapseEntries(wide, options.timelapseSeconds), card, { blend: true });
    }

    for (const [index, segment] of plan.entries()) {
      const name = `02-story-${String(index).padStart(2, "0")}`;
      if (segment.type === "push") {
        const { event } = segment.shot;
        const card = await renderCard(battleCard({ label: `${dateLabel(day)} · ${event.x}, ${event.y}`, headline: event.headline, text: event.text }), `card-${name}`);
        const out = join(buildDir, `${name}.mp4`);
        ffmpeg(pushInArgs({ files: segment.shot.files, zooms: segment.shot.zooms, stepSeconds: options.stepSeconds, holdSeconds: options.holdSeconds, fadeSeconds: options.fadeSeconds, overlayFile: card, out }));
        segments.push(out);
      } else if (segment.type === "front") {
        const { frames } = segment.front;
        const span = spanLabel(frames[0].at, frames.at(-1).at);
        const caption = segment.opener
          ? { label: title, headline: span }
          : segment.extra
            ? { label: `Elsewhere in the Sector · ${segment.front.x}, ${segment.front.y}`, headline: span }
            : { label: segment.shot.event.headline, headline: `${span} here` };
        const card = await renderCard(timelapseCard(caption), `card-${name}`);
        // Nothing valuable changed hands or went up there: the same day in half the time.
        encode(name, timelapseEntries(frames, segment.quiet ? options.frontSeconds / 2 : options.frontSeconds), card, { blend: true });
      } else if (backdrop) {
        const card = await renderCard(headlinesCard({ label: "Also today", stories: segment.stories }), `card-${name}`);
        encode(name, [{ file: backdrop, seconds: options.headlinesSeconds }], card);
      }
    }

    const outro = await renderCard(
      outroCard({ title: options.title, cta: "Free on iPhone and Android", url: STORE_LINKS.map((link) => link.label).join(" · "), standingsLabel: story?.title, standings: story?.board?.standings ?? [] }),
      "card-outro"
    );
    encode("03-outro", [{ file: backdrop, seconds: options.outroSeconds }], outro);
  } finally {
    await browser.close();
  }

  const listFile = join(buildDir, "segments.txt");
  writeFileSync(listFile, segmentList(segments));
  // clip.mp4 appears only once it is whole, and after caption.txt: the daily
  // poster takes an existing clip.mp4 as finished (daily.mjs).
  const clip = join(options.day, "clip.mp4");
  const partial = join(buildDir, "clip.partial.mp4");
  const silent = join(buildDir, "clip.silent.mp4");
  ffmpeg(joinArgs({ listFile, out: silent }));
  const track = options.music === false ? undefined : pickTrack(listTracks(options.music ?? join(dirname(options.day), "music")), day);
  if (track) ffmpeg(musicArgs({ video: silent, track, seconds: videoSeconds(silent), out: partial }));
  else renameSync(silent, partial);
  const caption = storyCaption({ title: story?.title, stories: story?.dailyStory ?? [], day });
  writeFileSync(join(options.day, "caption.txt"), `${caption}\n`);
  // Which track a day's clip played, to compare the tracks' views later.
  writeFileSync(join(options.day, "clip.json"), `${JSON.stringify({ music: track ? trackName(track) : null })}\n`);
  renameSync(partial, clip);

  const reveals = new Set(wide.map((frame) => frame.reveal));
  console.log(`clip: ${clip}`);
  console.log(`caption: ${join(options.day, "caption.txt")}`);
  console.log(`music: ${track ?? "none"}`);
  console.log(`${wide.length} wide frames, ${shots.length} story shots, ${plan.filter((entry) => entry.type === "front").length} front timelapses (${plan.filter((entry) => entry.extra).length} filling in, ${plan.filter((entry) => entry.quiet).length} at double speed)${plan[0]?.opener ? `, opening on ${plan[0].front.id} (change ${change.get(plan[0].front.id).toFixed(1)})` : ""}${story ? "" : " (the day was never closed: no story)"}${reveals.has("on") ? "" : " (map reveal was off: frames are fogged)"}`);
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
