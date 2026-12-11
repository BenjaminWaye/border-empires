import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright-core";

import { CARD, headlinesCard } from "./caption-cards.mjs";

import { readFronts, readStory, readStoryShots } from "./day-folder.mjs";
import { contestDay, frontFor, planFronts, previousStoryDay, storyBeats, storyCaption, storyDayKey, storySegments, storyTitle } from "./story-plan.mjs";
import { boardUrlFor, closeStoryDay, pruneFronts, shootFronts } from "./story-recorder.mjs";

// The live feed on 2026-12-10: the lead story (open war) and the alliance
// have no place; two of the stories do.
const dailyStory = [
  { type: "OPEN_WAR", headline: "Open War", text: "Rivetstone and Quillhaven are locked in open war.", significance: 541 },
  { type: "BLOODIEST_BATTLE", headline: "Bloodiest Battle", text: "Wayepoint lost 300 manpower.", significance: 100, x: 570, y: 300 },
  { type: "ALLIANCE_FORMED", headline: "Fealty Sworn", text: "Vanecliff has sworn fealty to Wayepoint.", significance: 70 },
  { type: "FIERCEST_FIGHTING", headline: "Fiercest Fighting", text: "The front changed hands 23 times.", significance: 23, x: 316, y: 240 }
];
const hotspot = { key: "HOTSPOT:20,178", kind: "HOTSPOT", headline: "Contested ground", text: "A and B", x: 20, y: 178, significance: -0.5 };

test("story days run 07:00 to 07:00 Stockholm, named by the date they start", () => {
  // Winter (CET, UTC+1): 06:59 local is still the day before; 07:00 starts the new one.
  assert.equal(storyDayKey(Date.parse("2026-12-11T05:59:00Z")), "2026-12-10");
  assert.equal(storyDayKey(Date.parse("2026-12-11T06:00:00Z")), "2026-12-11");
  // Summer (CEST, UTC+2): 07:00 local is 05:00 UTC.
  assert.equal(storyDayKey(Date.parse("2026-07-01T04:59:00Z")), "2026-06-30");
  assert.equal(storyDayKey(Date.parse("2026-07-01T05:00:00Z")), "2026-07-01");
  // Across a month end.
  assert.equal(previousStoryDay(Date.parse("2027-01-01T06:30:00Z")), "2026-12-31");
});

test("storyBeats films the update's places in its order and keeps the unlocated stories", () => {
  const beats = storyBeats(dailyStory, [hotspot]);
  assert.deepEqual(beats.map((beat) => [beat.event.kind, beat.film]), [["OPEN_WAR", false], ["BLOODIEST_BATTLE", true], ["ALLIANCE_FORMED", false], ["FIERCEST_FIGHTING", true]]);
  // Hotspots are only filler: the stories had places, so none is filmed.
  assert.ok(!beats.some((beat) => beat.fallback));
  // A later story at an already-filmed place is not filmed twice; the cap holds.
  const twice = storyBeats([...dailyStory, { type: "TOUGHEST_TARGET", headline: "T", text: "t", x: 572, y: 303 }], [], { maxShots: 1 });
  assert.deepEqual(twice.filter((beat) => beat.film).map((beat) => beat.event.kind), ["BLOODIEST_BATTLE"]);
});

test("a quiet day with no located story films the hotspots instead", () => {
  const beats = storyBeats([dailyStory[0]], [hotspot]);
  assert.deepEqual(beats.map((beat) => [beat.event.kind, beat.film, beat.fallback ?? false]), [["OPEN_WAR", false, false], ["HOTSPOT", true, true]]);
});

test("planFronts keeps existing fronts' centres and adds busy places up to the caps", () => {
  const events = [
    { key: "a", x: 100, y: 100, significance: 5 },
    { key: "b", x: 104, y: 98, significance: 4 },
    { key: "c", x: 300, y: 300, significance: 3 },
    { key: "d", x: 500, y: 20, significance: 2 }
  ];
  const planned = planFronts(events, [{ id: "102-101", x: 102, y: 101, frames: [] }], { perTick: 1, maxFronts: 8 });
  // a and b are the existing front; only one new one (c) per tick.
  assert.deepEqual(planned.map((front) => front.id), ["102-101", "300-300"]);
  assert.equal(planFronts(events, [], { perTick: 5, maxFronts: 2 }).length, 2);
});

test("frontFor picks the nearby front with the most frames", () => {
  const fronts = [{ id: "a", x: 570, y: 305, frames: [1, 2] }, { id: "b", x: 566, y: 299, frames: [1, 2, 3] }, { id: "c", x: 100, y: 100, frames: [1, 2, 3, 4] }];
  assert.equal(frontFor({ x: 570, y: 300 }, fronts).id, "b");
  assert.equal(frontFor({ x: 10, y: 10 }, fronts), undefined);
});

test("the title, day number and caption follow the update", () => {
  const board = { sectorNumber: 7, startedAt: Date.parse("2026-12-07T08:00:00Z") };
  assert.equal(contestDay(board.startedAt, Date.parse("2026-12-10T07:00:00Z")), 3);
  assert.equal(storyTitle({ board, closedAt: Date.parse("2026-12-11T06:00:00Z") }), "Sector #007 · Imperial Sector · Day 4");
  assert.equal(storyTitle({ board: undefined, closedAt: 1 }), undefined);
  const caption = storyCaption({ title: "Sector #007 · Imperial Sector · Day 4", stories: dailyStory.slice(0, 2), day: "2026-12-10", playUrl: "https://play.example", hashtags: ["#a"] });
  assert.equal(caption, "Sector #007 · Imperial Sector · Day 4\n• Open War: Rivetstone and Quillhaven are locked in open war.\n• Bloodiest Battle: Wayepoint lost 300 manpower.\n\nPlay free in your browser: https://play.example\n#a");
  assert.match(storyCaption({ stories: [], day: "2026-12-10", playUrl: "p", hashtags: [] }), /^24 hours of war, 2026-12-10/);
});

test("storySegments: push-in, then the front's timelapse when it has enough frames, then the unfilmed stories", () => {
  const beats = storyBeats(dailyStory);
  const stories = beats.map((beat) => beat.event);
  const [battle, fighting] = beats.filter((beat) => beat.film).map((beat) => ({ event: beat.event, frontId: beat.event.kind === "BLOODIEST_BATTLE" ? "f1" : "f2" }));
  const fronts = [{ id: "f1", frames: Array.from({ length: 6 }, (_, at) => ({ at })) }, { id: "f2", frames: [{ at: 1 }] }];
  const plan = storySegments({ stories, shots: [battle, fighting], fronts });
  assert.deepEqual(plan.map((segment) => segment.type), ["push", "front", "push", "headlines"]);
  assert.deepEqual(plan.at(-1).stories.map((story) => story.kind), ["OPEN_WAR", "ALLIANCE_FORMED"]);
});

// The live 2026-12-10 card ran three long stories off the bottom, under the Reels buttons.
test("the 'Also today' card ends above the bottom fifth with the longest real stories", async (t) => {
  let browser;
  try {
    browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : { channel: "chrome" });
  } catch {
    t.skip("no Chrome to render the card");
    return;
  }
  try {
    const long = "House Kettleford was the most attacked empire today — rivals hurled 13,850 manpower at them and 75 assaults broke through their garrisons; only 68 were thrown back.";
    const stories = storySegments({ stories: Array.from({ length: 4 }, (_, index) => ({ key: `s${index}`, headline: "Under Siege", text: long })) }).at(-1).stories;
    const page = await browser.newPage({ viewport: { width: CARD.width, height: CARD.height } });
    await page.setContent(headlinesCard({ label: "Also today", stories }));
    const bottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll(".item")].map((item) => item.getBoundingClientRect().bottom)));
    assert.ok(bottom <= CARD.height * 0.8, `card text ends at ${bottom}px of ${CARD.height}`);
  } finally {
    await browser.close();
  }
});

// A camera that writes a small file per shot and remembers where it looked.
const fakeCamera = () => {
  const shots = [];
  return {
    shots,
    reveal: "on",
    shoot: async ({ x, y, zoom, file }) => {
      shots.push({ x, y, zoom });
      writeFileSync(file, "img");
    }
  };
};

const recorderOptions = { frontsPerTick: 3, maxFronts: 8, frontZoom: 32, pushFrom: 16, pushTo: 96, pushSteps: 3, settleMs: 0, maxStoryShots: 4, activityFile: "unused" };

test("a closed day keeps the update and its push-ins; a push-in at a front ends on the front's zoom", async () => {
  const out = mkdtempSync(join(tmpdir(), "clips-story-"));
  const dayDir = join(out, "2026-12-10");
  mkdirSync(dayDir);
  const camera = fakeCamera();
  const log = () => {};
  // Through the day: the fighting at 316,240 became a front.
  await shootFronts(camera, recorderOptions, dayDir, [{ key: "h", x: 318, y: 241, significance: 1 }], log);
  assert.deepEqual(readFronts(dayDir).map((front) => [front.id, front.frames.length]), [["318-241", 1]]);
  assert.deepEqual(camera.shots[0], { x: 318, y: 241, zoom: 32 });

  const activity = { generatedAt: "2026-12-11T06:00:05Z", dailyStory, frontlineHotspots: [] };
  assert.equal(await closeStoryDay(camera, recorderOptions, dayDir, activity, log), true);
  const story = readStory(dayDir);
  assert.deepEqual(story.dailyStory.map((event) => event.kind), dailyStory.map((event) => event.type));
  const shots = readStoryShots(dayDir);
  assert.deepEqual(shots.map((shot) => [shot.event.kind, shot.frontId, shot.zooms.at(-1)]), [["BLOODIEST_BATTLE", undefined, 96], ["FIERCEST_FIGHTING", "318-241", 32]]);
  // The push-in into a front aims at the front's centre, so it cuts straight into its timelapse.
  assert.deepEqual(camera.shots.at(-1), { x: 318, y: 241, zoom: 32 });
  // Closed once: a second tick after 07:00 does nothing.
  assert.equal(await closeStoryDay(camera, recorderOptions, dayDir, activity, log), false);
  // A day the recorder never saw is not created.
  assert.equal(await closeStoryDay(camera, recorderOptions, join(out, "2026-12-01"), activity, log), false);
  assert.equal(existsSync(join(out, "2026-12-01")), false);
  rmSync(out, { recursive: true, force: true });
});

test("pruneFronts deletes old per-place frames and keeps everything else", () => {
  const out = mkdtempSync(join(tmpdir(), "clips-prune-"));
  for (const day of ["2026-12-01", "2026-12-09"]) {
    mkdirSync(join(out, day, "fronts"), { recursive: true });
    writeFileSync(join(out, day, "clip.mp4"), "v");
  }
  assert.deepEqual(pruneFronts(out, "2026-12-10", 7), [join(out, "2026-12-01", "fronts")]);
  assert.ok(existsSync(join(out, "2026-12-01", "clip.mp4")));
  assert.ok(existsSync(join(out, "2026-12-09", "fronts")));
  rmSync(out, { recursive: true, force: true });
});

test("the board sits beside the activity feed", () => {
  assert.equal(boardUrlFor("https://api.borderempires.com/api/activity"), "https://api.borderempires.com/sector/board");
});
