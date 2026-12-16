import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { GAME_TRACKS, listTracks, musicArgs, pickTrack, trackName } from "./music.mjs";

test("the game's own tracks come first, then audio files from the music folder", () => {
  const folder = mkdtempSync(join(tmpdir(), "clip-music-"));
  for (const name of ["b.mp3", "a.m4a", "notes.txt", ".hidden.mp3"]) writeFileSync(join(folder, name), "");
  assert.deepEqual(listTracks(folder, ["game.m4a"]), ["game.m4a", join(folder, "a.m4a"), join(folder, "b.mp3")]);
  assert.deepEqual(listTracks(join(folder, "missing"), ["game.m4a"]), ["game.m4a"]);
  assert.deepEqual(GAME_TRACKS.map(trackName), ["battle-v1", "battle-v2", "aetherium-frontier", "aether-forger-frontier"]);
});

test("each day takes the next track, and a rebuild of a day keeps its track", () => {
  const tracks = ["a", "b", "c"];
  const week = ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"].map((day) => pickTrack(tracks, day));
  assert.equal(new Set(week.slice(0, 3)).size, 3);
  assert.equal(week[3], week[0]);
  assert.equal(pickTrack(tracks, "2026-12-11"), week[1]);
  assert.equal(pickTrack([], "2026-12-11"), undefined);
  assert.throws(() => pickTrack(tracks, "yesterday"), /YYYY-MM-DD/);
});

test("the music runs exactly as long as the clip and fades out at its end", () => {
  const args = musicArgs({ video: "v.mp4", track: "t.m4a", seconds: 38, out: "o.mp4" });
  assert.equal(args[args.indexOf("-t") + 1], "38.000");
  assert.match(args[args.indexOf("-af") + 1], /afade=t=out:st=36\.000:d=2/);
  assert.equal(args[args.indexOf("-c:v") + 1], "copy");
  assert.ok(args.indexOf("-stream_loop") < args.indexOf("t.m4a"), "a short track loops instead of ending early");
  assert.throws(() => musicArgs({ video: "v", track: "t", seconds: 1, out: "o" }), /longer/);
});
