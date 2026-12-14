import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { chromium } from "playwright-core";

import { CARD, headlinesCard } from "./caption-cards.mjs";

import { readFronts, readStory, readStoryShots } from "./day-folder.mjs";
import { CAPTION_MAX, contestDay, frameChange, frontHadAction, frontFor, planFronts, previousStoryDay, storyBeats, storyCaption, storyDayKey, storySegments, storyTitle } from "./story-plan.mjs";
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

test("planFronts films the feed's busiest places, at existing fronts' centres", () => {
  const events = [
    { key: "a", x: 100, y: 100, significance: 5 },
    { key: "b", x: 104, y: 98, significance: 4 },
    { key: "c", x: 300, y: 300, significance: 3 },
    { key: "d", x: 500, y: 20, significance: 2 }
  ];
  const planned = planFronts(events, [{ id: "102-101", x: 102, y: 101, frames: [] }], { perTick: 1, maxFronts: 8 });
  // a and b are the existing front, filmed at its own centre; only one new one (c) per tick.
  assert.deepEqual(planned.map((front) => front.id), ["102-101", "300-300"]);
  assert.equal(planFronts(events, [], { perTick: 5, maxFronts: 2 }).length, 2);
});

// At 07:00 the feed is all of the day that just closed; those places must not keep every slot.
test("a front that leaves the feed stops being filmed, so a new battle gets a slot", () => {
  const morning = Array.from({ length: 8 }, (_, index) => ({ id: `${index * 50}-0`, x: index * 50, y: 0, frames: [] }));
  const afternoon = [{ key: "new", x: 400, y: 400, significance: 9 }, { key: "old", x: 0, y: 0, significance: 1 }];
  assert.deepEqual(planFronts(afternoon, morning, { perTick: 3, maxFronts: 8 }).map((front) => front.id), ["400-400", "0-0"]);
});

test("a place 10 tiles from a front is a new front: the front's frame would not show it", () => {
  const planned = planFronts([{ key: "x", x: 110, y: 100, significance: 1 }], [{ id: "100-100", x: 100, y: 100, frames: [] }]);
  assert.deepEqual(planned.map((front) => front.id), ["110-100"]);
  assert.equal(frontFor({ x: 110, y: 100 }, [{ id: "100-100", x: 100, y: 100, frames: [] }]), undefined);
});

test("the caption drops stories from the end to fit Instagram's 2,200 characters", () => {
  const stories = Array.from({ length: 30 }, (_, index) => ({ headline: `Story ${index}`, text: "x".repeat(120) }));
  const caption = storyCaption({ title: "T", stories, day: "d", links: [{ label: "Store", url: "https://s" }], hashtags: ["#a"] });
  assert.ok(caption.length <= CAPTION_MAX);
  assert.match(caption, /• Story 0:/);
  assert.doesNotMatch(caption, /Story 29/);
  assert.match(caption, /Free on iPhone and Android:\nStore: https:\/\/s\n#a$/);
  // A story without text is its headline alone, never "undefined".
  assert.doesNotMatch(storyCaption({ stories: [{ headline: "H" }], day: "d", hashtags: [] }), /undefined/);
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
  const caption = storyCaption({ title: "Sector #007 · Imperial Sector · Day 4", stories: dailyStory.slice(0, 2), day: "2026-12-10", hashtags: ["#a"] });
  assert.equal(caption, "Sector #007 · Imperial Sector · Day 4\n• Open War: Rivetstone and Quillhaven are locked in open war.\n• Bloodiest Battle: Wayepoint lost 300 manpower.\n\nFree on iPhone and Android:\nApp Store: https://apps.apple.com/us/app/border-empires/id6825524099\nGoogle Play: https://play.google.com/store/apps/details?id=com.borderempires.game\n#a");
  assert.match(storyCaption({ stories: [], day: "2026-12-10", hashtags: [] }), /^24 hours of war, 2026-12-10/);
});

test("storySegments: push-in, then the front's timelapse when it has enough frames, then the unfilmed stories", () => {
  const beats = storyBeats(dailyStory);
  const stories = beats.map((beat) => beat.event);
  const [battle, fighting] = beats.filter((beat) => beat.film).map((beat) => ({ event: beat.event, frontId: beat.event.kind === "BLOODIEST_BATTLE" ? "f1" : "f2" }));
  const fronts = [{ id: "f1", frames: Array.from({ length: 6 }, (_, at) => ({ at })) }, { id: "f2", frames: [{ at: 1 }] }];
  const plan = storySegments({ stories, shots: [battle, fighting], fronts });
  // The one place with a usable front opens the clip: its timelapse, then the push-in naming it.
  assert.deepEqual(plan.map((segment) => [segment.type, segment.shot?.event.kind]), [
    ["front", "BLOODIEST_BATTLE"],
    ["push", "BLOODIEST_BATTLE"],
    ["push", "FIERCEST_FIGHTING"],
    ["headlines", undefined]
  ]);
  assert.equal(plan[0].opener, true);
  assert.deepEqual(plan.at(-1).stories.map((story) => story.kind), ["OPEN_WAR", "ALLIANCE_FORMED"]);
});

// 2026-12-11 opened on 12 seconds of a still map; the Open War front, 22 seconds in, was the strong shot.
test("the clip opens on the front that changed most, and the rest follow by change", () => {
  const frames = Array.from({ length: 6 }, (_, at) => ({ at }));
  const shot = (key, frontId) => ({ event: { key, kind: key }, frontId });
  const fronts = ["quiet", "war", "middling"].map((id) => ({ id, frames }));
  const change = new Map([["quiet", 1], ["war", 9], ["middling", 4]]);
  const plan = storySegments({ shots: [shot("A", "quiet"), shot("B", "war"), shot("C", "middling"), shot("D", undefined)], fronts, change });
  assert.deepEqual(plan.map((segment) => `${segment.type} ${segment.shot.event.key}`), ["front B", "push B", "push C", "front C", "push A", "front A", "push D"]);
  assert.deepEqual(plan.map((segment) => segment.opener === true), [true, false, false, false, false, false, false]);
  // No front timelapse at all: nothing is an opener, so the builder opens on the wide frames.
  assert.ok(storySegments({ shots: [shot("D", undefined)] }).every((segment) => segment.opener !== true));
});

test("a front had action when something valuable in frame got a new owner or went up", () => {
  const frame = (valuables) => ({ at: 0, valuables });
  const town = (ownerId) => ({ x: 1, y: 1, ownerId, kinds: ["town"] });
  const farm = (ownerId, kinds = ["resource"]) => ({ x: 2, y: 2, ownerId, kinds });
  // A capture.
  assert.equal(frontHadAction([frame([town("a")]), frame([town("a")]), frame([town("b")])]), true);
  assert.equal(frontHadAction([frame([farm("a")]), frame([farm("b")])]), true);
  // Nothing happened.
  assert.equal(frontHadAction([frame([town("a"), farm(null)]), frame([town("a"), farm(null)])]), false);
  // A building went up: on new ground, or on a resource tile that had none.
  assert.equal(frontHadAction([frame([]), frame([town("a")])]), true);
  assert.equal(frontHadAction([frame([farm("a")]), frame([farm("a", ["resource", "economicStructure"])])]), true);
  // A building torn down is not a building going up.
  assert.equal(frontHadAction([frame([farm("a", ["resource", "fort"])]), frame([farm("a")])]), false);
  // Frames from before the client had the hook say nothing.
  assert.equal(frontHadAction([{ at: 0 }, frame([town("a")])]), undefined);
});

test("a front where something valuable was taken opens; a front where nothing was is quiet", () => {
  const town = (ownerId) => ({ x: 1, y: 1, ownerId, kinds: ["town"] });
  const frames = (owners) => owners.map((ownerId, at) => ({ at, valuables: ownerId ? [town(ownerId)] : [] }));
  const fronts = [
    { id: "busy", frames: frames(["a", "a", "a", "a", "a", "a"]) },
    { id: "taken", frames: frames(["a", "a", "a", "b", "b", "b"]) },
    { id: "unknown", frames: Array.from({ length: 6 }, (_, at) => ({ at })) }
  ];
  const shot = (key, frontId) => ({ event: { key, kind: key }, frontId });
  // "busy" moved most on screen, but a town changed hands at "taken".
  const change = new Map([["busy", 9], ["taken", 2], ["unknown", 1]]);
  const plan = storySegments({ shots: [shot("A", "busy"), shot("B", "taken"), shot("C", "unknown")], fronts, change });
  assert.deepEqual(plan.map((segment) => `${segment.type} ${segment.shot.event.key}${segment.quiet ? " quiet" : ""}`), [
    "front B",
    "push B",
    "push A",
    "front A quiet",
    "push C",
    "front C"
  ]);
});

// 2026-12-12's update put its only two places on one spot (158, 22): the clip
// showed one frontier for 14 seconds while 15 other filmed fronts went unused.
test("a day with fewer than four places fills up with the busiest other fronts", () => {
  const day = (count, valuables) => Array.from({ length: count }, (_, at) => ({ at, ...(valuables ? { valuables: valuables(at) } : {}) }));
  const town = (ownerId) => [{ x: 1, y: 1, ownerId, kinds: ["town"] }];
  const fronts = [
    { id: "158-22", x: 158, y: 22, frames: day(81) },
    { id: "moved", x: 110, y: 47, frames: day(138) },
    { id: "taken", x: 27, y: 177, frames: day(40, (at) => town(at < 20 ? "a" : "b")) },
    { id: "middling", x: 175, y: 189, frames: day(111) },
    { id: "still", x: 37, y: 284, frames: day(104, () => town("a")) },
    { id: "brief", x: 602, y: 58, frames: day(5) }
  ];
  const change = new Map([["158-22", 9], ["moved", 8], ["taken", 2], ["middling", 5], ["still", 7], ["brief", 20]]);
  const shot = { event: { key: "BIGGEST_DEFEAT:158,22", kind: "BIGGEST_DEFEAT" }, frontId: "158-22" };
  const plan = storySegments({ shots: [shot], fronts, change });
  assert.deepEqual(plan.map((segment) => `${segment.type} ${segment.front?.id ?? segment.shot.event.kind}${segment.extra ? " extra" : ""}${segment.quiet ? " quiet" : ""}`), [
    "front 158-22",
    "push BIGGEST_DEFEAT",
    // A town changed hands at "taken"; then by change. "still" had nothing taken: double speed. "brief" is too short.
    "front taken extra",
    "front moved extra",
    "front still extra quiet"
  ]);
  // A day that names four places adds nothing.
  const four = ["a", "b", "c", "d"].map((key) => ({ event: { key, kind: key } }));
  assert.ok(storySegments({ shots: four, fronts, change }).every((segment) => !segment.extra));
  const label = (segment) => `${segment.type} ${segment.front?.id ?? segment.shot.event.kind}${segment.opener ? " opener" : ""}${segment.extra ? " extra" : ""}`;
  // Two places on one front are one place shown: three extras still come.
  const twice = [shot, { event: { key: "FIERCEST:158,22", kind: "FIERCEST" }, frontId: "158-22" }];
  assert.equal(storySegments({ shots: twice, fronts, change }).filter((segment) => segment.extra).length, 3);
  // No place has a front: the best extra opens instead of the fixed wide view.
  const unplaced = { event: { key: "x", kind: "UNDER_SIEGE" } };
  assert.deepEqual(storySegments({ shots: [unplaced], fronts, change }).map(label), [
    "front taken opener",
    "push UNDER_SIEGE",
    "front 158-22 extra",
    "front moved extra"
  ]);
  // minPlaces 0 (a day never closed, or --max-battles 0) adds nothing.
  assert.ok(storySegments({ shots: [shot], fronts, change }, { minPlaces: 0 }).every((segment) => !segment.extra && !(segment.opener && !segment.shot)));
});

test("frameChange is the mean per-channel difference, 0 for unusable renders", () => {
  assert.equal(frameChange(Buffer.from([0, 10, 20, 30]), Buffer.from([0, 20, 20, 0])), 10);
  assert.equal(frameChange(Buffer.from([1, 2]), Buffer.from([1, 2, 3])), 0);
  assert.equal(frameChange(Buffer.alloc(0), Buffer.alloc(0)), 0);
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

test("each front frame records the towns, buildings and resources in frame, when the client can say", async () => {
  const dayDir = join(mkdtempSync(join(tmpdir(), "clips-valuables-")), "2026-12-12");
  const asked = [];
  const camera = { ...fakeCamera(), valuables: async (query) => (asked.push(query), [{ x: 1, y: 2, ownerId: "ai-1", kinds: ["town"] }]) };
  await shootFronts(camera, recorderOptions, dayDir, [{ key: "h", x: 40, y: 50, significance: 1 }], () => {});
  assert.deepEqual(asked, [{ x: 40, y: 50, halfWidth: 8, halfHeight: 15 }]);
  assert.deepEqual(readFronts(dayDir)[0].frames[0].valuables, [{ x: 1, y: 2, ownerId: "ai-1", kinds: ["town"] }]);
  // An older client without the hook: the frame is recorded without them.
  await shootFronts({ ...fakeCamera(), valuables: async () => undefined }, recorderOptions, dayDir, [{ key: "h", x: 40, y: 50, significance: 1 }], () => {});
  assert.equal(readFronts(dayDir)[0].frames.at(-1).valuables, undefined);
  rmSync(dirname(dayDir), { recursive: true, force: true });
});

const recorderOptions = { frontsPerTick: 3, maxFronts: 8, frontZoom: 32, pushFrom: 16, pushTo: 96, pushSteps: 3, settleMs: 0, maxStoryShots: 4, activityFile: "unused" };

test("a front by a pole is filmed off it, and the push-in into it ends on the same centre", async () => {
  const out = mkdtempSync(join(tmpdir(), "clips-pole-"));
  const dayDir = join(out, "2026-12-13");
  mkdirSync(dayDir);
  const camera = fakeCamera();
  const hot = [{ key: "h", x: 158, y: 22, significance: 1 }];
  await shootFronts(camera, recorderOptions, dayDir, hot, () => {});
  await shootFronts(camera, recorderOptions, dayDir, hot, () => {});
  // Every frame from the same shifted centre: the timelapse never jumps.
  assert.deepEqual(camera.shots, [{ x: 158, y: 28, zoom: 32 }, { x: 158, y: 28, zoom: 32 }]);
  const [front] = readFronts(dayDir);
  assert.deepEqual([front.id, front.camera], ["158-22", { x: 158, y: 28 }]);
  const fierce = { type: "FIERCEST_FIGHTING", headline: "Fiercest Fighting", text: "t", x: 158, y: 22 };
  await closeStoryDay(camera, recorderOptions, dayDir, { generatedAt: "2026-12-14T06:00:05Z", dailyStory: [fierce], frontlineHotspots: [] }, () => {});
  assert.deepEqual(camera.shots.at(-1), { x: 158, y: 28, zoom: 32 });
});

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

test("the board sits on the activity feed's host, whatever the feed URL's tail", () => {
  for (const feed of ["https://api.borderempires.com/api/activity", "https://api.borderempires.com/api/activity/", "https://api.borderempires.com/api/activity?x=1"]) {
    assert.equal(boardUrlFor(feed), "https://api.borderempires.com/sector/board");
  }
});

test("a re-close after a crash drops the earlier attempt's push-ins", async () => {
  const out = mkdtempSync(join(tmpdir(), "clips-reclose-"));
  const dayDir = join(out, "2026-12-10");
  const stale = join(dayDir, "story-shots", "00-old-place-1-1");
  mkdirSync(stale, { recursive: true });
  writeFileSync(join(stale, "shot.json"), JSON.stringify({ event: { key: "old" }, order: 0, zooms: [1, 2], files: [join(stale, "00.png"), join(stale, "01.png")] }));
  writeFileSync(join(stale, "00.png"), "i");
  writeFileSync(join(stale, "01.png"), "i");
  await closeStoryDay(fakeCamera(), recorderOptions, dayDir, { dailyStory }, () => {});
  assert.deepEqual(readStoryShots(dayDir).map((shot) => shot.event.kind), ["BLOODIEST_BATTLE", "FIERCEST_FIGHTING"]);
  rmSync(out, { recursive: true, force: true });
});

test("a front started before cameras were saved keeps its own centre, through the day and into its push-in", async () => {
  const out = mkdtempSync(join(tmpdir(), "clips-legacy-front-"));
  const dayDir = join(out, "2026-12-13");
  const frontDir = join(dayDir, "fronts", "158-22");
  mkdirSync(frontDir, { recursive: true });
  writeFileSync(join(frontDir, "front.json"), JSON.stringify({ id: "158-22", x: 158, y: 22, firstAt: 1 }));
  const camera = fakeCamera();
  await shootFronts(camera, recorderOptions, dayDir, [{ key: "h", x: 158, y: 22, significance: 1 }], () => {});
  assert.deepEqual(camera.shots, [{ x: 158, y: 22, zoom: 32 }]);
  const fierce = { type: "FIERCEST_FIGHTING", headline: "Fiercest Fighting", text: "t", x: 158, y: 22 };
  await closeStoryDay(camera, recorderOptions, dayDir, { generatedAt: "2026-12-14T06:00:05Z", dailyStory: [fierce], frontlineHotspots: [] }, () => {});
  assert.deepEqual(camera.shots.at(-1), { x: 158, y: 22, zoom: 32 });
  rmSync(out, { recursive: true, force: true });
});
