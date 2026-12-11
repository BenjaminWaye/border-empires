import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

import { choosePage, codeFromRedirect, parseArgs as parseAuthArgs, runAuth } from "./auth.mjs";
import { clipIsStale, parseArgs, postDay, todayAt } from "./daily.mjs";
import { facebookReelState, postFacebookReel, postInstagramReel } from "./meta-publish.mjs";
import { configuredPlatforms, lockDay, platformsToPost, previousDay, readPostLog, readSecrets, tiktokDaysLeft, writePostLog, writeSecrets } from "./post-store.mjs";
import { refreshTikTok, sendToTikTokInbox, tiktokAuthorizeUrl, uploadChunks } from "./tiktok-publish.mjs";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A fetch that answers each call with the next reply whose matcher fits, and records the calls. */
const fakeFetch = (routes) => {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const route = routes.find((candidate) => candidate.match(String(url), init) && (candidate.times ?? 1) > 0);
    if (!route) throw new Error(`unexpected request ${init.method ?? "GET"} ${url}`);
    route.times = (route.times ?? 1) - 1;
    return typeof route.reply === "function" ? route.reply(String(url), init) : route.reply;
  };
  return { fn, calls };
};
const noSleep = async () => {};
const bytes = new Uint8Array([1, 2, 3, 4]);

test("Facebook Reel: start, upload with the page token, finish as published, wait for publishing", async () => {
  const { fn, calls } = fakeFetch([
    { match: (url, init) => url.endsWith("/v27.0/page-1/video_reels") && init.headers?.["Content-Type"] === "application/json", reply: json({ video_id: "vid-9" }) },
    { match: (url) => url === "https://rupload.facebook.com/video-upload/v27.0/vid-9", reply: json({ success: true }) },
    { match: (url, init) => url.endsWith("/video_reels") && String(init.body).includes("upload_phase=finish"), reply: json({ success: true }) },
    { match: (url) => url.includes("/vid-9?fields=status"), reply: json({ status: { video_status: "processing", publishing_phase: { status: "in_progress" } } }) },
    { match: (url) => url.includes("/vid-9?fields=status"), reply: json({ status: { video_status: "ready", publishing_phase: { status: "complete", publish_status: "published" } } }) }
  ]);
  const result = await postFacebookReel({ fetch: fn, sleep: noSleep, pageId: "page-1", pageToken: "PT", bytes, description: "Day 3" });
  assert.deepEqual(result, { id: "vid-9", pending: false });
  assert.equal(calls[1].init.headers.Authorization, "OAuth PT");
  assert.equal(calls[1].init.headers.file_size, "4");
  const finish = new URLSearchParams(calls[2].init.body);
  assert.equal(finish.get("video_state"), "PUBLISHED");
  assert.equal(finish.get("description"), "Day 3");
});

test("Facebook Reel: a slow publish is reported pending, not retried into a second post", async () => {
  const { fn } = fakeFetch([
    { match: (url, init) => url.endsWith("/video_reels") && init.headers?.["Content-Type"] === "application/json", reply: json({ video_id: "v" }) },
    { match: (url) => url.startsWith("https://rupload"), reply: json({ success: true }) },
    { match: (url, init) => url.endsWith("/video_reels"), reply: json({ success: true }) },
    { match: (url) => url.includes("fields=status"), times: 3, reply: () => json({ status: { video_status: "processing" } }) }
  ]);
  assert.deepEqual(await postFacebookReel({ fetch: fn, sleep: noSleep, pageId: "p", pageToken: "t", bytes, pollAttempts: 3 }), { id: "v", pending: true });
});

test("facebookReelState reads both spellings and surfaces errors", () => {
  assert.equal(facebookReelState({ publishing_phase: { status: "completed" } }), "done");
  assert.equal(facebookReelState({ processing_phase: { status: "error", error: { message: "bad codec" } } }), "failed: bad codec");
  assert.equal(facebookReelState({ video_status: "upload_failed" }), "failed: upload_failed");
  assert.equal(facebookReelState({ video_status: "processing" }), undefined);
});

test("Meta errors carry the Graph message", async () => {
  const { fn } = fakeFetch([{ match: () => true, reply: json({ error: { message: "(#200) missing pages_manage_posts" } }, 403) }]);
  await assert.rejects(postFacebookReel({ fetch: fn, sleep: noSleep, pageId: "p", pageToken: "t", bytes }), /HTTP 403\): \(#200\) missing pages_manage_posts/);
});

test("Instagram Reel: resumable container, upload to its uri, publish once FINISHED", async () => {
  const { fn, calls } = fakeFetch([
    { match: (url) => url.endsWith("/ig-1/media"), reply: json({ id: "c-1", uri: "https://rupload.facebook.com/ig-api-upload/v27.0/c-1" }) },
    { match: (url) => url === "https://rupload.facebook.com/ig-api-upload/v27.0/c-1", reply: json({ success: true }) },
    { match: (url) => url.includes("/c-1?fields=status_code"), reply: json({ status_code: "IN_PROGRESS" }) },
    { match: (url) => url.includes("/c-1?fields=status_code"), reply: json({ status_code: "FINISHED" }) },
    { match: (url) => url.endsWith("/ig-1/media_publish"), reply: json({ id: "m-7" }) }
  ]);
  assert.deepEqual(await postInstagramReel({ fetch: fn, sleep: noSleep, igUserId: "ig-1", token: "PT", bytes, caption: "hi" }), { id: "m-7" });
  const create = new URLSearchParams(calls[0].init.body);
  assert.equal(create.get("media_type"), "REELS");
  assert.equal(create.get("upload_type"), "resumable");
  assert.equal(new URLSearchParams(calls[4].init.body).get("creation_id"), "c-1");
});

test("Instagram Reel: an ERROR container is not published", async () => {
  const { fn, calls } = fakeFetch([
    { match: (url) => url.endsWith("/media"), reply: json({ id: "c" }) },
    { match: (url) => url.startsWith("https://rupload"), reply: json({ success: true }) },
    { match: (url) => url.includes("status_code"), reply: json({ status_code: "ERROR" }) }
  ]);
  await assert.rejects(postInstagramReel({ fetch: fn, sleep: noSleep, igUserId: "i", token: "t", bytes }), /ERROR/);
  assert.equal(calls.some((call) => call.url.includes("media_publish")), false);
});

test("uploadChunks: one piece up to 64 MB, 10 MB chunks with the tail folded into the last", () => {
  assert.deepEqual(uploadChunks(30), { chunkSize: 30, ranges: [[0, 29]] });
  const MB = 1024 * 1024;
  const big = uploadChunks(95 * MB);
  assert.equal(big.chunkSize, 10 * MB);
  assert.equal(big.ranges.length, 9);
  assert.deepEqual(big.ranges.at(-1), [80 * MB, 95 * MB - 1]);
  assert.throws(() => uploadChunks(0), /empty/);
});

test("TikTok: refresh is form-encoded and returns the replacement refresh token", async () => {
  const { fn, calls } = fakeFetch([{ match: (url) => url.endsWith("/v2/oauth/token/"), reply: json({ access_token: "A", refresh_token: "R2", expires_in: 7200 }) }]);
  const tokens = await refreshTikTok(fn, { clientKey: "k", clientSecret: "s", refreshToken: "R1" });
  assert.equal(tokens.refresh_token, "R2");
  const body = new URLSearchParams(calls[0].init.body);
  assert.equal(body.get("grant_type"), "refresh_token");
  assert.equal(body.get("refresh_token"), "R1");
});

test("TikTok: OAuth error strings are thrown", async () => {
  const { fn } = fakeFetch([{ match: () => true, reply: json({ error: "invalid_grant", error_description: "Refresh token is invalid or expired." }, 400) }]);
  await assert.rejects(refreshTikTok(fn, { clientKey: "k", clientSecret: "s", refreshToken: "x" }), /Refresh token is invalid/);
});

test("TikTok: inbox upload sends one ranged PUT and stops at SEND_TO_USER_INBOX", async () => {
  const { fn, calls } = fakeFetch([
    { match: (url) => url.endsWith("/inbox/video/init/"), reply: json({ data: { publish_id: "p-1", upload_url: "https://up.tiktok/x?sig=1" }, error: { code: "ok" } }) },
    { match: (url) => url === "https://up.tiktok/x?sig=1", reply: new Response(null, { status: 201 }) },
    { match: (url) => url.endsWith("/status/fetch/"), reply: json({ data: { status: "PROCESSING_UPLOAD" }, error: { code: "ok" } }) },
    { match: (url) => url.endsWith("/status/fetch/"), reply: json({ data: { status: "SEND_TO_USER_INBOX" }, error: { code: "ok" } }) }
  ]);
  assert.deepEqual(await sendToTikTokInbox({ fetch: fn, sleep: noSleep, accessToken: "A", bytes }), { id: "p-1", status: "SEND_TO_USER_INBOX" });
  assert.deepEqual(JSON.parse(calls[0].init.body).source_info, { source: "FILE_UPLOAD", video_size: 4, chunk_size: 4, total_chunk_count: 1 });
  assert.equal(calls[1].init.headers["Content-Range"], "bytes 0-3/4");
  assert.equal(calls[0].init.headers.Authorization, "Bearer A");
});

test("TikTok: an API error code fails the upload", async () => {
  const { fn } = fakeFetch([{ match: () => true, reply: json({ error: { code: "spam_risk_too_many_pending_share", message: "too many pending" } }, 403) }]);
  await assert.rejects(sendToTikTokInbox({ fetch: fn, sleep: noSleep, accessToken: "A", bytes }), /too many pending/);
});

test("tiktokAuthorizeUrl asks only for upload scopes", () => {
  const url = new URL(tiktokAuthorizeUrl({ clientKey: "k", redirectUri: "https://borderempires.com/", state: "s" }));
  assert.equal(url.searchParams.get("scope"), "user.info.basic,video.upload");
  assert.equal(url.searchParams.get("response_type"), "code");
});

test("codeFromRedirect checks state and reports refusals", () => {
  assert.equal(codeFromRedirect("https://borderempires.com/?code=abc%2A1&state=s1", "s1"), "abc*1");
  assert.throws(() => codeFromRedirect("https://borderempires.com/?code=abc&state=old", "s1"), /state does not match/);
  assert.throws(() => codeFromRedirect("https://borderempires.com/?error=access_denied&state=s1", "s1"), /access_denied/);
});

test("choosePage takes the only Page, or the one named", () => {
  const pages = [{ id: "1", name: "Border Empires" }, { id: "2", name: "Other" }];
  assert.equal(choosePage([pages[0]]).id, "1");
  assert.equal(choosePage(pages, "Border Empires").id, "1");
  assert.equal(choosePage(pages, "2").id, "2");
  assert.throws(() => choosePage(pages), /pick a Page/);
});

test("argument checks", () => {
  assert.throws(() => parseArgs([]), /--out is required/);
  assert.throws(() => parseArgs(["--out", "x", "--at", "9:00"]), /HH:MM/);
  assert.throws(() => parseArgs(["--out", "x", "--platforms", "youtube"]), /unknown platform youtube/);
  assert.throws(() => parseArgs(["--out", "x", "--day", "2026-12-06", "--at", "09:00"]), /not both/);
  assert.deepEqual(parseArgs(["--out", "x", "--platforms", "facebook, tiktok"]).platforms, ["facebook", "tiktok"]);
  assert.throws(() => parseAuthArgs(["youtube"]), /usage/);
});

test("post-store: day keys, secrets mode, what is left to post", () => {
  // 07:30 in Stockholm: the story day that closed at 07:00 started the day before.
  assert.equal(previousDay(Date.parse("2026-12-07T06:30:00Z")), "2026-12-06");
  // 01:30 in Stockholm: the 2026-12-06 story day is still open, so the last closed one is the 5th.
  assert.equal(previousDay(Date.parse("2026-12-07T00:30:00Z")), "2026-12-05");
  assert.equal(new Date(todayAt(Date.parse("2026-12-07T15:00:00"), "09:30")).getHours(), 9);
  assert.deepEqual(configuredPlatforms({ meta: { pageId: "p", pageToken: "t" } }), { facebook: true, instagram: false, tiktok: false });
  assert.deepEqual(platformsToPost(["tiktok", "facebook", "instagram"], { facebook: { id: "1" }, instagram: { error: "x" } }), ["instagram", "tiktok"]);
  const dir = mkdtempSync(join(tmpdir(), "be-secrets-"));
  const file = join(dir, "s.json");
  writeSecrets(file, { meta: { pageId: "p" } });
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(readSecrets(file), { meta: { pageId: "p" } });
});

test("postDay posts each platform once, keeps going after a failure and saves the rotated TikTok token", async () => {
  const out = mkdtempSync(join(tmpdir(), "be-daily-"));
  const dayDir = join(out, "2026-12-06");
  mkdirSync(dayDir);
  writeFileSync(join(dayDir, "clip.mp4"), bytes);
  writeFileSync(join(dayDir, "caption.txt"), "Day 3 of the war\n");
  const secretsFile = join(out, "secrets.json");
  writeSecrets(secretsFile, { meta: { pageId: "p", pageToken: "PT", igUserId: "ig" }, tiktok: { clientKey: "k", clientSecret: "s", refreshToken: "R1" } });
  const { fn } = fakeFetch([
    { match: (url, init) => url.endsWith("/video_reels") && init.headers?.["Content-Type"] === "application/json", reply: json({ video_id: "v" }) },
    { match: (url) => url.includes("/video-upload/"), reply: json({ success: true }) },
    { match: (url) => url.endsWith("/video_reels"), reply: json({ success: true }) },
    { match: (url) => url.includes("fields=status&"), reply: json({ status: { publishing_phase: { status: "complete" } } }) },
    // Instagram is broken today.
    { match: (url) => url.endsWith("/ig/media"), reply: json({ error: { message: "IG down" } }, 500) },
    { match: (url) => url.endsWith("/oauth/token/"), reply: json({ access_token: "A", refresh_token: "R2" }) },
    { match: (url) => url.endsWith("/init/"), reply: json({ data: { publish_id: "t1", upload_url: "https://up/x" }, error: { code: "ok" } }) },
    { match: (url) => url === "https://up/x", reply: new Response(null, { status: 201 }) },
    { match: (url) => url.endsWith("/status/fetch/"), reply: json({ data: { status: "SEND_TO_USER_INBOX" }, error: { code: "ok" } }) }
  ]);
  const lines = [];
  const options = { out, day: "2026-12-06", secretsFile };
  const failed = await postDay(options, { fetch: fn, log: (line) => lines.push(line), build: () => assert.fail("clip exists; no build") });
  assert.deepEqual(failed, ["instagram"]);
  const log = readPostLog(dayDir);
  assert.equal(log.facebook.id, "v");
  assert.equal(log.tiktok.id, "t1");
  assert.match(log.instagram.error, /IG down/);
  assert.equal(readSecrets(secretsFile).tiktok.refreshToken, "R2");
  assert.ok(lines.some((line) => line.includes("Day 3 of the war") && line.includes("TikTok")));

  // A rerun only retries Instagram.
  const retry = fakeFetch([
    { match: (url) => url.endsWith("/ig/media"), reply: json({ id: "c", uri: "https://rupload.facebook.com/ig-api-upload/v27.0/c" }) },
    { match: (url) => url.startsWith("https://rupload"), reply: json({ success: true }) },
    { match: (url) => url.includes("status_code"), reply: json({ status_code: "FINISHED" }) },
    { match: (url) => url.endsWith("/media_publish"), reply: json({ id: "m" }) }
  ]);
  assert.deepEqual(await postDay(options, { fetch: retry.fn, log: () => {} }), []);
  assert.equal(retry.calls.length, 4);
  assert.equal(JSON.parse(readFileSync(join(dayDir, "posted.json"), "utf8")).instagram.id, "m");
});

test("postDay refuses platforms that are not set up", async () => {
  const out = mkdtempSync(join(tmpdir(), "be-daily-"));
  mkdirSync(join(out, "2026-12-06"));
  const secretsFile = join(out, "s.json");
  writeSecrets(secretsFile, {});
  await assert.rejects(postDay({ out, day: "2026-12-06", secretsFile, platforms: ["tiktok"] }, { fetch: () => assert.fail() }), /tiktok not set up/);
});

// Review findings on PR #3216: each of these failed (or could not be expressed) before the fix.

test("Facebook Reel: a failing status check after finish is pending, not a failure to retry", async () => {
  const { fn } = fakeFetch([
    { match: (url, init) => url.endsWith("/video_reels") && init.headers?.["Content-Type"] === "application/json", reply: json({ video_id: "v" }) },
    { match: (url) => url.startsWith("https://rupload"), reply: json({ success: true }) },
    { match: (url) => url.endsWith("/video_reels"), reply: json({ success: true }) },
    { match: (url) => url.includes("fields=status"), times: 2, reply: () => json({ error: { message: "temporarily unavailable" } }, 500) }
  ]);
  assert.deepEqual(await postFacebookReel({ fetch: fn, sleep: noSleep, pageId: "p", pageToken: "t", bytes, pollAttempts: 2 }), { id: "v", pending: true });
});

test("Instagram: no answer to media_publish is marked maybePosted", async () => {
  const { fn } = fakeFetch([
    { match: (url) => url.endsWith("/media"), reply: json({ id: "c" }) },
    { match: (url) => url.startsWith("https://rupload"), reply: json({ success: true }) },
    { match: (url) => url.includes("status_code"), reply: json({ status_code: "FINISHED" }) },
    { match: (url) => url.endsWith("/media_publish"), reply: () => Promise.reject(new TypeError("fetch failed")) }
  ]);
  await assert.rejects(postInstagramReel({ fetch: fn, sleep: noSleep, igUserId: "i", token: "t", bytes }), (error) => error.maybePosted === true);
});

test("TikTok: a failing status check after the upload is pending, not a second draft", async () => {
  const { fn } = fakeFetch([
    { match: (url) => url.endsWith("/init/"), reply: json({ data: { publish_id: "p", upload_url: "https://up/x" }, error: { code: "ok" } }) },
    { match: (url) => url === "https://up/x", reply: new Response(null, { status: 201 }) },
    { match: (url) => url.endsWith("/status/fetch/"), times: 2, reply: () => Promise.reject(new TypeError("fetch failed")) }
  ]);
  assert.deepEqual(await sendToTikTokInbox({ fetch: fn, sleep: noSleep, accessToken: "A", bytes, pollAttempts: 2 }), { id: "p", status: "PENDING", pending: true });
});

const dayWithClip = () => {
  const out = mkdtempSync(join(tmpdir(), "be-daily-"));
  const dayDir = join(out, "2026-12-06");
  mkdirSync(dayDir);
  writeFileSync(join(dayDir, "clip.mp4"), bytes);
  writeFileSync(join(dayDir, "caption.txt"), "cap\n");
  const secretsFile = join(out, "s.json");
  writeSecrets(secretsFile, { meta: { pageId: "p", pageToken: "PT", igUserId: "ig" } });
  return { out, dayDir, secretsFile, options: { out, day: "2026-12-06", secretsFile, platforms: ["instagram"] } };
};

test("postDay: an uncertain publish is logged and never retried", async () => {
  const { dayDir, options } = dayWithClip();
  const { fn } = fakeFetch([
    { match: (url) => url.endsWith("/media"), reply: json({ id: "c" }) },
    { match: (url) => url.startsWith("https://rupload"), reply: json({ success: true }) },
    { match: (url) => url.includes("status_code"), reply: json({ status_code: "FINISHED" }) },
    { match: (url) => url.endsWith("/media_publish"), reply: () => Promise.reject(new TypeError("socket hang up")) }
  ]);
  assert.deepEqual(await postDay(options, { fetch: fn, log: () => {} }), []);
  assert.equal(readPostLog(dayDir).instagram.uncertain, true);
  const lines = [];
  assert.deepEqual(await postDay(options, { fetch: () => assert.fail("no request on rerun"), log: (line) => lines.push(line) }), []);
  assert.ok(lines.some((line) => line.includes("may already be posted")));
});

test("postDay: a second run on the same day is refused while the first holds the lock", async () => {
  const { dayDir, options } = dayWithClip();
  const release = lockDay(dayDir);
  await assert.rejects(postDay(options, { fetch: () => assert.fail(), log: () => {} }), /being posted by another run/);
  release();
  // A lock left by a dead process is taken over.
  writeFileSync(join(dayDir, "posting.lock"), "999999");
  assert.equal(typeof lockDay(dayDir, { alive: () => false }), "function");
});

test("postDay: a clip without its caption is rebuilt, not left stuck", async () => {
  const { dayDir, options } = dayWithClip();
  rmSync(join(dayDir, "caption.txt"));
  let built = 0;
  await postDay({ ...options, dryRun: true }, { log: () => {}, build: () => { built += 1; writeFileSync(join(dayDir, "caption.txt"), "rebuilt\n"); } });
  assert.equal(built, 1);
});

test("postDay: no platform set up is an error, not a silent success", async () => {
  const { out, secretsFile } = dayWithClip();
  writeSecrets(secretsFile, {});
  await assert.rejects(postDay({ out, day: "2026-12-06", secretsFile }, { log: () => {} }), /no platform is set up/);
});

test("post-store: stale temp files are replaced, expiry is counted in days", () => {
  const dir = mkdtempSync(join(tmpdir(), "be-secrets-"));
  const file = join(dir, "s.json");
  writeFileSync(`${file}.tmp-${process.pid}`, "old", { mode: 0o644 });
  writeSecrets(file, { a: 1 });
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(tiktokDaysLeft({ refreshExpiresAt: "2026-12-20T00:00:00Z" }, Date.parse("2026-12-07T00:00:00Z")), 13);
  assert.equal(tiktokDaysLeft({}, 0), undefined);
  writePostLog(dir, { facebook: { id: "1" } });
  assert.deepEqual(readPostLog(dir), { facebook: { id: "1" } });
});

test("clips:auth keeps an entry another sign-in saved while it was waiting", async () => {
  const dir = mkdtempSync(join(tmpdir(), "clips-auth-"));
  const secrets = join(dir, "secrets.json");
  writeSecrets(secrets, {});
  const answers = { "Meta app ID: ": "app", "Meta app secret: ": "secret" };
  const hidden = [];
  const ask = async (question, { secret = false } = {}) => {
    if (secret) hidden.push(question);
    // While this run waits for the token, a TikTok sign-in finishes beside it.
    if (question.startsWith("User access token")) {
      writeSecrets(secrets, { ...readSecrets(secrets), tiktok: { clientKey: "k", clientSecret: "s", refreshToken: "r" } });
      return "short-token";
    }
    return answers[question];
  };
  const { fn } = fakeFetch([
    { match: (url) => url.includes("/oauth/access_token"), reply: json({ access_token: "long-token" }) },
    { match: (url) => url.includes("/me/accounts"), reply: json({ data: [{ id: "61", name: "Border Empires", access_token: "page-token", instagram_business_account: { id: "17" } }] }) }
  ]);
  await runAuth({ platform: "meta", secrets }, { ask, fetch: fn, log: () => {} });
  // The app secret and the user token are asked without echo; the app ID is not.
  assert.deepEqual(hidden, ["Meta app secret: ", "User access token from Graph API Explorer: "]);
  const saved = readSecrets(secrets);
  assert.equal(saved.tiktok?.refreshToken, "r");
  assert.equal(saved.meta.pageId, "61");
  assert.equal(saved.meta.igUserId, "17");
  rmSync(dir, { recursive: true, force: true });
});

test("clips:auth refuses a corrupt secrets file before asking anything", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "clips-auth-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const secrets = join(dir, "secrets.json");
  writeFileSync(secrets, "{ \"meta\": {}, }");
  let asked = 0;
  const ask = async () => {
    asked += 1;
    return "x";
  };
  await assert.rejects(runAuth({ platform: "meta", secrets }, { ask, fetch: async () => json({}), log: () => {} }), SyntaxError);
  assert.equal(asked, 0);
});

// A --dry-run preview at 07:05 built the clip before the day closed; the 07:30 post must not reuse it.
test("a clip built before the day's update was saved is rebuilt", () => {
  const dir = mkdtempSync(join(tmpdir(), "clips-stale-"));
  assert.equal(clipIsStale(dir), true);
  writeFileSync(join(dir, "clip.mp4"), "v");
  writeFileSync(join(dir, "caption.txt"), "c");
  utimesSync(join(dir, "clip.mp4"), new Date(1_000_000), new Date(1_000_000));
  assert.equal(clipIsStale(dir), false);
  writeFileSync(join(dir, "story.json"), "{}");
  assert.equal(clipIsStale(dir), true);
  utimesSync(join(dir, "clip.mp4"), new Date(), new Date(Date.now() + 60_000));
  assert.equal(clipIsStale(dir), false);
  rmSync(dir, { recursive: true, force: true });
});
