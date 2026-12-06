#!/usr/bin/env node
// Turns one day of record.mjs captures into a 9:16 MP4 for TikTok, Reels and
// Shorts, plus the text to post under it:
//
//   1. timelapse of the wide frames (the borders moving open the clip),
//   2. a zoomed-in push-in at each of the day's top battles, captioned with
//      the activity feed's own headline,
//   3. a closing card with where to play.
//
//   pnpm clips:build --day .local-data/marketing-clips/2026-12-06
//
// Writes <day>/clip.mp4 and <day>/caption.txt. The video is silent on
// purpose: add a trending sound in the TikTok/Instagram editor when posting.
// Needs ffmpeg on PATH (any build: captions are PNGs, not drawtext).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { chromium } from "playwright-core";

import { battleCard, CARD, outroCard, spanLabel, timelapseCard } from "./caption-cards.mjs";
import { postCaption, sampleFrames, timelapseTiming } from "./clip-plan.mjs";
import { concatList, joinArgs, listSeconds, pushInArgs, segmentArgs, segmentList } from "./ffmpeg-plan.mjs";

const DEFAULTS = {
  maxBattles: 3,
  timelapseSeconds: 12,
  // Push-in: one continuous zoom, stepSeconds per zoom step, crossfading between stills over fadeSeconds.
  stepSeconds: 0.35,
  fadeSeconds: 0.12,
  holdSeconds: 2,
  outroSeconds: 2.5,
  playUrl: "https://play.borderempires.com",
  title: "Border Empires"
};

const usage = () => console.log(`Usage: node scripts/marketing-clips/build-clip.mjs --day <dir> [options]

  --day <dir>              A day folder written by record.mjs (required)
  --max-battles <n>        Battle push-ins to include (default ${DEFAULTS.maxBattles})
  --timelapse-seconds <n>  Target timelapse length (default ${DEFAULTS.timelapseSeconds})
  --play-url <url>         Shown on the closing card and in the caption (default ${DEFAULTS.playUrl})
`);

const parseArgs = (argv) => {
  const options = { ...DEFAULTS };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} needs a value`);
    index += 1;
    if (arg === "--day") options.day = resolve(value);
    else if (arg === "--play-url") options.playUrl = value;
    else if (arg === "--max-battles" || arg === "--timelapse-seconds") {
      const number = Number(value);
      if (!(number >= 0)) throw new Error(`${arg} needs a non-negative number, got ${value}`);
      options[arg === "--max-battles" ? "maxBattles" : "timelapseSeconds"] = number;
    } else throw new Error(`Unknown option ${arg}`);
  }
  if (!options.day || !existsSync(options.day)) throw new Error("--day must name an existing day folder");
  return options;
};

const readWideFrames = (dayDir) => {
  const file = join(dayDir, "wide.jsonl");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((frame) => existsSync(frame.file))
    .sort((a, b) => a.at - b.at);
};

const readShots = (dayDir) => {
  const shotsDir = join(dayDir, "shots");
  if (!existsSync(shotsDir)) return [];
  return readdirSync(shotsDir)
    .map((id) => join(shotsDir, id, "shot.json"))
    .filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, "utf8")))
    .filter((shot) => shot.files.length > 0 && shot.files.every((frame) => existsSync(frame)))
    .sort((a, b) => b.event.significance - a.event.significance);
};

const dateLabel = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const launchBrowser = () =>
  chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : { channel: "chrome" });

const ffmpeg = (args) => execFileSync("ffmpeg", args, { stdio: ["ignore", "inherit", "inherit"] });

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  const day = basename(options.day);
  const buildDir = join(options.day, "build");
  mkdirSync(buildDir, { recursive: true });
  const wide = readWideFrames(options.day);
  const shots = readShots(options.day).slice(0, options.maxBattles);
  if (wide.length < 2 && shots.length === 0) throw new Error(`${options.day}: nothing to build (need 2+ wide frames or a battle shot)`);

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

  try {
    if (wide.length >= 2) {
      const { frameSeconds } = timelapseTiming(wide.length, { targetSeconds: options.timelapseSeconds });
      const frames = sampleFrames(wide, Math.max(2, Math.round(options.timelapseSeconds / frameSeconds)));
      const card = await renderCard(
        timelapseCard({ label: dateLabel(day), headline: spanLabel(wide[0].at, wide.at(-1).at) }),
        "card-timelapse"
      );
      encode("01-timelapse", frames.map((frame) => ({ file: frame.file, seconds: frameSeconds })), card, { blend: true });
    }

    for (const [index, shot] of shots.entries()) {
      const card = await renderCard(battleCard({ label: `${dateLabel(day)} · ${shot.event.x}, ${shot.event.y}`, headline: shot.event.headline, text: shot.event.text }), `card-battle-${index}`);
      const out = join(buildDir, `02-battle-${index}.mp4`);
      ffmpeg(pushInArgs({ files: shot.files, zooms: shot.zooms, stepSeconds: options.stepSeconds, holdSeconds: options.holdSeconds, fadeSeconds: options.fadeSeconds, overlayFile: card, out }));
      segments.push(out);
    }

    const closing = wide.at(-1)?.file ?? shots.at(-1).files.at(-1);
    const outro = await renderCard(outroCard({ title: options.title, cta: "Play free in your browser", url: options.playUrl.replace(/^https?:\/\//, "") }), "card-outro");
    encode("03-outro", [{ file: closing, seconds: options.outroSeconds }], outro);
  } finally {
    await browser.close();
  }

  const listFile = join(buildDir, "segments.txt");
  writeFileSync(listFile, segmentList(segments));
  const clip = join(options.day, "clip.mp4");
  ffmpeg(joinArgs({ listFile, out: clip }));
  const caption = postCaption(shots.map((shot) => shot.event), { day, playUrl: options.playUrl });
  writeFileSync(join(options.day, "caption.txt"), `${caption}\n`);

  const reveals = new Set(wide.map((frame) => frame.reveal));
  console.log(`clip: ${clip}`);
  console.log(`caption: ${join(options.day, "caption.txt")}`);
  console.log(`${wide.length} wide frames, ${shots.length} battle shots${reveals.has("on") ? "" : " (map reveal was off: frames are fogged)"}`);
};

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
