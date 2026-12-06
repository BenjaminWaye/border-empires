import test from "node:test";
import assert from "node:assert/strict";

import { battleCard, spanLabel } from "./caption-cards.mjs";
import { locatedEvents, postCaption, pushInZooms, rankShots, sampleFrames, timelapseTiming, unfilmedShots } from "./clip-plan.mjs";
import { concatList, listSeconds, segmentArgs } from "./ffmpeg-plan.mjs";
import { defaultActivityUrl, parseArgs } from "./record.mjs";

const activity = {
  dailyStory: [
    { type: "BLOODIEST_BATTLE", headline: "Bloodiest battle", text: "Vael broke through.", significance: 9, x: 42, y: 302 },
    { type: "OPEN_WAR", headline: "Open war", text: "Reach and Pact traded 38 tiles.", significance: 7, x: 200, y: 90 },
    // No place on the map: nothing to film.
    { type: "STRONGEST_EMPIRE", headline: "Standing", text: "Vael leads.", significance: 5 }
  ],
  biggestBattle24h: { attackerName: "Vael", defenderName: "Reach", x: 41, y: 303, at: 1 },
  frontlineHotspots: [{ x: 300, y: 10, flips24h: 14, contestedByNames: ["Reach", "Pact", "Ash"] }]
};

test("locatedEvents keeps only events with a tile and names hotspot sides", () => {
  const events = locatedEvents(activity);
  assert.deepEqual(events.map((event) => event.kind), ["BLOODIEST_BATTLE", "OPEN_WAR", "BATTLE", "HOTSPOT"]);
  assert.equal(events.at(-1).text, "Reach, Pact and Ash");
  assert.deepEqual(locatedEvents(undefined), []);
});

test("rankShots keeps the more significant of two events at the same place", () => {
  const shots = rankShots(locatedEvents(activity));
  // The raw battle at 41,303 is the same front as the story at 42,302.
  assert.deepEqual(shots.map((shot) => shot.kind), ["BLOODIEST_BATTLE", "OPEN_WAR", "HOTSPOT"]);
});

test("unfilmedShots skips events already filmed and places already filmed", () => {
  const events = locatedEvents(activity);
  const shots = unfilmedShots(events, { seenKeys: new Set(["OPEN_WAR:200,90"]), seenPlaces: [{ x: 305, y: 15 }] });
  assert.deepEqual(shots.map((shot) => shot.kind), ["BLOODIEST_BATTLE"]);
});

test("pushInZooms runs geometrically from start to end", () => {
  assert.deepEqual(pushInZooms({ from: 16, to: 96, steps: 6 }), [16, 22.9, 32.8, 46.9, 67.1, 96]);
  assert.throws(() => pushInZooms({ from: 16, to: 96, steps: 1 }));
});

test("timelapseTiming fills the target length within the frame-time clamps", () => {
  assert.deepEqual(timelapseTiming(144, { targetSeconds: 12 }), { frameSeconds: 12 / 144, totalSeconds: 12 });
  // Too few frames: each is capped at half a second rather than stretched.
  assert.deepEqual(timelapseTiming(3, { targetSeconds: 12 }), { frameSeconds: 0.5, totalSeconds: 1.5 });
  assert.deepEqual(timelapseTiming(0), { frameSeconds: 0, totalSeconds: 0 });
});

test("sampleFrames spreads evenly and keeps the first and last frame", () => {
  const frames = Array.from({ length: 10 }, (_, index) => index);
  assert.deepEqual(sampleFrames(frames, 4), [0, 3, 6, 9]);
  assert.deepEqual(sampleFrames(frames, 20), frames);
});

test("postCaption leads with the top story and ends with the play link and hashtags", () => {
  const caption = postCaption(rankShots(locatedEvents(activity)).slice(0, 2), { day: "2026-12-06", playUrl: "https://play.example", hashtags: ["#a"] });
  assert.equal(caption, "Vael broke through.\n• Open war: Reach and Pact traded 38 tiles.\n\nPlay free in your browser: https://play.example\n#a");
});

test("spanLabel only claims 24 hours when the frames span about a day", () => {
  assert.equal(spanLabel(0, 23 * 3_600_000), "24 hours of war");
  assert.equal(spanLabel(0, 5 * 3_600_000), "5 hours of war");
  assert.equal(spanLabel(0, 3 * 60_000), "3 minutes of war");
});

test("battleCard escapes House names", () => {
  const html = battleCard({ label: "x", headline: "<b>War</b>", text: `House "O'Neil" & co` });
  assert.ok(html.includes("&lt;b&gt;War&lt;/b&gt;"));
  assert.ok(html.includes("House &quot;O&#39;Neil&quot; &amp; co"));
  assert.ok(!html.includes("<b>War</b>"));
});

test("concatList repeats the last still so its duration counts, and quotes paths", () => {
  const list = concatList([{ file: "/a/one.png", seconds: 0.3 }, { file: "/a/it's.png", seconds: 2.2 }]);
  assert.equal(list, "ffconcat version 1.0\nfile '/a/one.png'\nduration 0.300\nfile '/a/it'\\''s.png'\nduration 2.200\nfile '/a/it'\\''s.png'\n");
  assert.equal(listSeconds([{ seconds: 0.3 }, { seconds: 2.2 }]), 2.5);
});

test("segmentArgs ends a captioned segment on the stills, not the looping caption", () => {
  const args = segmentArgs({ listFile: "l.txt", overlayFile: "c.png", seconds: 3.7, out: "o.mp4" });
  const filter = args[args.indexOf("-filter_complex") + 1];
  assert.ok(filter.includes("shortest=1"));
  assert.equal(args[args.indexOf("-t") + 1], "3.700");
  assert.ok(!args.includes("-shortest"));
  assert.throws(() => segmentArgs({ listFile: "l.txt", out: "o.mp4" }));
});

test("record parseArgs refuses the dev bypass away from localhost and derives the feed URL", () => {
  assert.throws(() => parseArgs(["--url", "https://play.borderempires.com/", "--player", "ai-1"]), /localhost/);
  assert.equal(parseArgs(["--player", "ai-1"]).activityUrl, "http://localhost:3101/api/activity");
  assert.equal(defaultActivityUrl("https://play.borderempires.com/"), "https://api.borderempires.com/api/activity");
  assert.equal(defaultActivityUrl("https://staging.borderempires.com/"), "https://api-staging.borderempires.com/api/activity");
  assert.deepEqual(parseArgs(["--viewport", "1080x1920"]).viewport, { width: 1080, height: 1920, scale: 1 });
});
