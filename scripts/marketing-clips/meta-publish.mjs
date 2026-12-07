// Publishing a clip as a Reel to a Facebook Page and its linked Instagram
// professional account, through Meta's Graph API.
//
// Request shapes follow Meta's "Reels Publishing API" guide and the Instagram
// "Content Publishing" guide (resumable upload, Facebook Login path), read
// 2026-12-07. Both use the Page access token: a long-lived Page token does not
// expire, so the daily job needs no sign-in (see auth.mjs).
//
// Every function takes `fetch` and `sleep` so the tests can drive them
// without the network.

export const GRAPH_VERSION = "v27.0";
const GRAPH = "https://graph.facebook.com";
const RUPLOAD = "https://rupload.facebook.com";

/** Reads a response as JSON and throws with Meta's error message on failure. */
export const graphJson = async (response, what) => {
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text };
  }
  if (!response.ok || body.error) {
    const detail = body.error?.message ?? body.raw ?? text;
    throw new Error(`${what} failed (HTTP ${response.status}): ${detail}`);
  }
  return body;
};

/**
 * Runs the request that makes a post public. If it gets no answer at all
 * (connection reset, timeout), the post may or may not have gone out, so the
 * error is marked `maybePosted` and the daily run does not retry it.
 */
export const irreversible = async (request, what) => {
  try {
    return await request();
  } catch (error) {
    throw Object.assign(new Error(`${what}: no answer (${error.message}); it may have been posted`), { maybePosted: true });
  }
};

const form = (params) => new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined));

/** Polls `check` until it returns a value other than undefined, or throws after `attempts`. */
export const pollUntil = async (check, { sleep, intervalMs, attempts, what }) => {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const result = await check();
    if (result !== undefined) return result;
    if (attempt < attempts) await sleep(intervalMs);
  }
  throw new Error(`${what}: still not done after ${attempts} checks`);
};

const uploadBinary = async (fetchFn, url, token, bytes, what) =>
  graphJson(
    await fetchFn(url, {
      method: "POST",
      headers: { Authorization: `OAuth ${token}`, offset: "0", file_size: String(bytes.byteLength) },
      body: bytes
    }),
    what
  );

/**
 * Where a Facebook Reel is after `finish`: "done", "failed: <reason>" or
 * undefined (still going). The guide spells the phase status both "complete"
 * and "completed".
 */
export const facebookReelState = (status = {}) => {
  const phases = [status.uploading_phase, status.processing_phase, status.publishing_phase];
  const failed = phases.find((phase) => phase?.status === "error");
  if (failed || status.video_status === "error" || status.video_status === "upload_failed" || status.video_status === "expired") {
    return `failed: ${failed?.error?.message ?? status.video_status}`;
  }
  const publishing = status.publishing_phase;
  if (publishing?.publish_status === "published" || publishing?.status === "complete" || publishing?.status === "completed") return "done";
  return undefined;
};

/** Uploads and publishes a Facebook Reel; returns its video id. */
export const postFacebookReel = async ({ fetch: fetchFn, sleep, pageId, pageToken, bytes, description, version = GRAPH_VERSION, pollMs = 10_000, pollAttempts = 60 }) => {
  const start = await graphJson(
    await fetchFn(`${GRAPH}/${version}/${pageId}/video_reels`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ upload_phase: "start", access_token: pageToken })
    }),
    "Facebook Reel start"
  );
  const videoId = start.video_id;
  if (!videoId) throw new Error("Facebook Reel start returned no video_id");
  await uploadBinary(fetchFn, `${RUPLOAD}/video-upload/${version}/${videoId}`, pageToken, bytes, "Facebook Reel upload");
  const finish = await irreversible(
    () =>
      fetchFn(`${GRAPH}/${version}/${pageId}/video_reels`, {
        method: "POST",
        body: form({ access_token: pageToken, video_id: videoId, upload_phase: "finish", video_state: "PUBLISHED", description })
      }),
    `Facebook Reel ${videoId} finish`
  );
  await graphJson(finish, "Facebook Reel finish");
  // Once `finish` has succeeded the Reel is on its way out: a slow status is
  // reported as pending rather than thrown, or a retry would post it twice.
  let state;
  for (let attempt = 1; attempt <= pollAttempts && state === undefined; attempt += 1) {
    if (attempt > 1) await sleep(pollMs);
    try {
      const body = await graphJson(await fetchFn(`${GRAPH}/${version}/${videoId}?${form({ fields: "status", access_token: pageToken })}`), "Facebook Reel status");
      state = facebookReelState(body.status);
    } catch {
      // A failed status check says nothing about the Reel; keep waiting.
    }
  }
  if (state !== undefined && state !== "done") throw new Error(`Facebook Reel ${videoId} ${state}`);
  return { id: videoId, pending: state === undefined };
};

/** Uploads and publishes an Instagram Reel (resumable upload); returns the media id. */
export const postInstagramReel = async ({ fetch: fetchFn, sleep, igUserId, token, bytes, caption, version = GRAPH_VERSION, pollMs = 15_000, pollAttempts = 40 }) => {
  const container = await graphJson(
    await fetchFn(`${GRAPH}/${version}/${igUserId}/media`, {
      method: "POST",
      body: form({ media_type: "REELS", upload_type: "resumable", caption, share_to_feed: "true", access_token: token })
    }),
    "Instagram container"
  );
  if (!container.id) throw new Error("Instagram container returned no id");
  const uploadUrl = container.uri ?? `${RUPLOAD}/ig-api-upload/${version}/${container.id}`;
  await uploadBinary(fetchFn, uploadUrl, token, bytes, "Instagram upload");
  await pollUntil(
    async () => {
      const body = await graphJson(await fetchFn(`${GRAPH}/${version}/${container.id}?${form({ fields: "status_code", access_token: token })}`), "Instagram status");
      if (body.status_code === "FINISHED") return true;
      if (body.status_code === "ERROR" || body.status_code === "EXPIRED") throw new Error(`Instagram container ${container.id}: ${body.status_code}`);
      return undefined;
    },
    { sleep, intervalMs: pollMs, attempts: pollAttempts, what: `Instagram container ${container.id}` }
  );
  const published = await graphJson(
    await irreversible(
      () => fetchFn(`${GRAPH}/${version}/${igUserId}/media_publish`, { method: "POST", body: form({ creation_id: container.id, access_token: token }) }),
      `Instagram container ${container.id} publish`
    ),
    "Instagram publish"
  );
  return { id: published.id };
};
