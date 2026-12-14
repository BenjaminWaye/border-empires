import { isAbsolute } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

import { battleCard, spanLabel } from "./caption-cards.mjs";
import { locatedEvents, offPoles, parseJsonLines, pushInZooms, rankShots, sampleFrames, timelapseTiming, wideCentreFor } from "./clip-plan.mjs";
import { concatList, listSeconds, pushInArgs, pushInSeconds, pushInStepSeconds, segmentArgs } from "./ffmpeg-plan.mjs";
import { assertProfileFree, chromeExecutable, loginArgs, profileOwner } from "./profile-login.mjs";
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

test("segmentArgs blends stills into each other only when asked", () => {
  const filterOf = (args) => args[args.indexOf("-filter_complex") + 1];
  assert.ok(filterOf(segmentArgs({ listFile: "l.txt", seconds: 2, blend: true, out: "o.mp4" })).includes("framerate=fps=30:interp_start=0:interp_end=255:scene=100"));
  assert.ok(!filterOf(segmentArgs({ listFile: "l.txt", seconds: 2, out: "o.mp4" })).includes("framerate="));
});

test("pushIn timing: steady steps, a doubled easing last step, then the hold", () => {
  assert.deepEqual(pushInStepSeconds(3, 0.35), [0.35, 0.35, 0.7]);
  assert.equal(pushInSeconds({ stills: 4, stepSeconds: 0.35, holdSeconds: 2 }), 3.4);
});

test("pushInArgs fades each still in as the previous one reaches its framing", () => {
  const args = pushInArgs({ files: ["a.png", "b.png", "c.png"], zooms: [16, 32, 64], stepSeconds: 0.4, holdSeconds: 2, fadeSeconds: 0.1, overlayFile: "cap.png", out: "o.mp4" });
  const filter = args[args.indexOf("-filter_complex") + 1];
  // Fades start where each zoom step ends: 0.4s, then 0.4 + 0.8 (the eased last step).
  assert.ok(filter.includes("xfade=transition=fade:duration=0.100:offset=0.400[x1]"));
  assert.ok(filter.includes("xfade=transition=fade:duration=0.100:offset=1.200[x2]"));
  // A step's still stays on through the next fade; the first step keeps zooming past 2x, the last step eases out.
  assert.deepEqual(args.filter((arg, index) => args[index - 1] === "-t"), ["0.500", "0.900", "2.000", "3.200"]);
  assert.ok(filter.includes("z='pow(2.00000,(on/12))'"));
  assert.ok(filter.includes("z='pow(2.00000,1-pow(1-min((on/24),1),2))'"));
  // The caption is the input after the stills.
  assert.ok(filter.includes("[x2][3:v]overlay=0:0:format=auto:shortest=1"));
  assert.throws(() => pushInArgs({ files: ["a.png"], zooms: [16], stepSeconds: 0.4, holdSeconds: 2, fadeSeconds: 0.1, out: "o.mp4" }));
});

test("wideCentreFor centres on the top battle, not the average of distant ones", () => {
  // The average of 42,302 / 200,90 / 300,10 would be empty map at about 181,134.
  assert.deepEqual(wideCentreFor(locatedEvents(activity)), { x: 42, y: 302 });
  assert.equal(wideCentreFor([]), undefined);
});

test("parseJsonLines skips a half-written last line instead of throwing", () => {
  assert.deepEqual(parseJsonLines('{"a":1}\n{"a":2}\n{"a":'), [{ a: 1 }, { a: 2 }]);
});

test("record parseArgs resolves --out and rejects options that would fail every tick", () => {
  assert.ok(isAbsolute(parseArgs(["--player", "ai-1"]).out));
  for (const bad of [["--push-steps", "2.5"], ["--push-steps", "1"], ["--interval-min", "0"], ["--reload-hours", "0"], ["--max-shots-per-day", "-1"], ["--push-to", "300"], ["--push-from", "96", "--push-to", "16"]]) {
    assert.throws(() => parseArgs(bad), Error, bad.join(" "));
  }
});

test("--login opens plain Chrome, never a Playwright one (Google refuses sign-in under automation)", () => {
  const args = loginArgs("/p", "https://staging.example/");
  assert.deepEqual(args, ["--user-data-dir=/p", "--no-first-run", "--no-default-browser-check", "--new-window", "https://staging.example/"]);
  assert.ok(!args.some((arg) => arg.includes("automation") || arg.includes("remote-debugging")));
  assert.equal(chromeExecutable({ platform: "darwin", env: { CHROME_PATH: "/x/chrome" }, exists: () => false }), "/x/chrome");
  assert.equal(chromeExecutable({ platform: "darwin", env: {}, exists: () => true }), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  assert.throws(() => chromeExecutable({ platform: "darwin", env: {}, exists: () => false }), /CHROME_PATH/);
});

test("profileOwner: only a live Chrome on this host holds the profile", () => {
  const lock = (target) => ({ readLink: () => target, host: "mac.lan", alive: (pid) => pid === 42 });
  assert.equal(profileOwner("/p", lock("mac.lan-42")), 42);
  assert.equal(profileOwner("/p", lock("mac.lan-7")), undefined); // crashed Chrome: stale lock
  assert.equal(profileOwner("/p", lock("other-host-42")), undefined);
  assert.equal(profileOwner("/p", { readLink: () => { throw new Error("ENOENT"); } }), undefined);
  assert.throws(() => assertProfileFree("/p", lock("mac.lan-42")), /open in another Chrome \(pid 42\)/);
});

// 2026-12-12's wide view at y 297 and 2026-12-13's at y 22 filled a third of
// every frame with the polar mountains (rows 0-10 and 309-319, wrapping).
test("offPoles keeps a frame's view off the polar mountains, with the place still in shot", () => {
  // Wide view, zoom 12 in a 960-pixel-tall view: 40 tiles half-height, ~44 up and ~32 down.
  assert.deepEqual(offPoles({ x: 574, y: 297 }, { zoom: 12, keep: 12 }), { x: 574, y: 277 });
  assert.deepEqual(offPoles({ x: 158, y: 22 }, { zoom: 12, keep: 12 }), { x: 158, y: 54 });
  // Mid-map: untouched.
  assert.deepEqual(offPoles({ x: 10, y: 160 }, { zoom: 12, keep: 12 }), { x: 10, y: 160 });
  // A front at zoom 32 (15 tiles half-height): fully clear of the pole.
  assert.deepEqual(offPoles({ x: 158, y: 22 }, { zoom: 32, keep: 8 }), { x: 158, y: 28 });
  // Right by the pole the place must stay `keep` tiles inside the frame: shifted only that far.
  assert.deepEqual(offPoles({ x: 0, y: 12 }, { zoom: 12, keep: 12 }), { x: 0, y: 44 });
  // Zoomed out past the room between the poles: left alone.
  assert.deepEqual(offPoles({ x: 0, y: 12 }, { zoom: 1 }), { x: 0, y: 12 });
});

test("the day's wide centre: a chosen battle by a pole is moved off it, --wide-x/--wide-y are used as given", async () => {
  const { wideCentre } = await import("./record.mjs");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const base = { wideZoom: 12, viewport: { width: 540, height: 960 } };
  const camera = { centre: async () => undefined };
  const chosen = mkdtempSync(join(tmpdir(), "clips-wide-"));
  assert.deepEqual(await wideCentre(chosen, base, [{ key: "b", x: 574, y: 297, significance: 1 }], camera), { x: 574, y: 277 });
  // Saved for the rest of the day.
  assert.deepEqual(await wideCentre(chosen, base, [{ key: "b", x: 10, y: 160, significance: 1 }], camera), { x: 574, y: 277 });
  const pinned = mkdtempSync(join(tmpdir(), "clips-wide-"));
  assert.deepEqual(await wideCentre(pinned, { ...base, wideX: 574, wideY: 300 }, [], camera), { x: 574, y: 300 });
  rmSync(chosen, { recursive: true, force: true });
  rmSync(pinned, { recursive: true, force: true });
});
