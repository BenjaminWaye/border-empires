// Sending a clip to the TikTok account's inbox (drafts) through the Content
// Posting API's Upload endpoint. The owner opens the TikTok notification and
// presses Post: TikTok's rules make an unaudited app post privately, and do
// not audit tools that only upload to your own accounts, so a fully automatic
// public post is not allowed (docs/marketing-clips.md, "TikTok").
//
// Request shapes follow TikTok's "Upload" reference, "Get Post Status" and
// "Manage User Access Tokens" pages, read 2026-12-07. Access tokens last two
// hours; refresh tokens last 180 days and are replaced on every refresh, so
// the caller must store the returned refresh token.

import { irreversible } from "./meta-publish.mjs";

const API = "https://open.tiktokapis.com";
const TOKEN_URL = `${API}/v2/oauth/token/`;
export const TIKTOK_SCOPES = "user.info.basic,video.upload";

/** TikTok answers 200 with `error.code` "ok" on success; anything else throws. */
export const tiktokJson = async (response, what) => {
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text };
  }
  const code = body.error?.code;
  if (!response.ok || (code && code !== "ok") || (body.error && typeof body.error === "string")) {
    const detail = body.error?.message || body.error_description || (typeof body.error === "string" ? body.error : "") || body.raw || code;
    throw new Error(`${what} failed (HTTP ${response.status}): ${detail}`);
  }
  return body;
};

/** The sign-in page the owner opens once, from auth.mjs. */
export const tiktokAuthorizeUrl = ({ clientKey, redirectUri, state }) =>
  `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({ client_key: clientKey, response_type: "code", scope: TIKTOK_SCOPES, redirect_uri: redirectUri, state })}`;

const tokenRequest = async (fetchFn, params, what) => {
  const body = await tiktokJson(
    await fetchFn(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params) }),
    what
  );
  if (!body.access_token || !body.refresh_token) throw new Error(`${what} returned no tokens`);
  return body;
};

/** Exchanges the sign-in code for tokens. */
export const exchangeTikTokCode = (fetchFn, { clientKey, clientSecret, code, redirectUri }) =>
  tokenRequest(fetchFn, { client_key: clientKey, client_secret: clientSecret, code, grant_type: "authorization_code", redirect_uri: redirectUri }, "TikTok sign-in");

/** A fresh access token plus the replacement refresh token. */
export const refreshTikTok = (fetchFn, { clientKey, clientSecret, refreshToken }) =>
  tokenRequest(fetchFn, { client_key: clientKey, client_secret: clientSecret, grant_type: "refresh_token", refresh_token: refreshToken }, "TikTok token refresh");

const MB = 1024 * 1024;

/**
 * Chunking for FILE_UPLOAD: under 64 MB goes in one piece; above that, 10 MB
 * chunks with the remainder folded into the last (TikTok allows a last chunk
 * up to 128 MB, and total_chunk_count is size / chunk_size rounded down).
 */
export const uploadChunks = (size) => {
  if (size <= 0) throw new Error("empty video");
  if (size <= 64 * MB) return { chunkSize: size, ranges: [[0, size - 1]] };
  const chunkSize = 10 * MB;
  const count = Math.floor(size / chunkSize);
  const ranges = Array.from({ length: count }, (_, index) => [index * chunkSize, index === count - 1 ? size - 1 : (index + 1) * chunkSize - 1]);
  return { chunkSize, ranges };
};

/** Uploads the clip to the creator's inbox and waits until TikTok has delivered it there. */
export const sendToTikTokInbox = async ({ fetch: fetchFn, sleep, accessToken, bytes, pollMs = 10_000, pollAttempts = 60 }) => {
  const auth = { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json; charset=UTF-8" };
  const { chunkSize, ranges } = uploadChunks(bytes.byteLength);
  const init = await tiktokJson(
    await fetchFn(`${API}/v2/post/publish/inbox/video/init/`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ source_info: { source: "FILE_UPLOAD", video_size: bytes.byteLength, chunk_size: chunkSize, total_chunk_count: ranges.length } })
    }),
    "TikTok upload init"
  );
  const { publish_id: publishId, upload_url: uploadUrl } = init.data ?? {};
  if (!publishId || !uploadUrl) throw new Error("TikTok upload init returned no publish_id/upload_url");

  for (const [index, [first, last]] of ranges.entries()) {
    const put = () =>
      fetchFn(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "video/mp4", "Content-Length": String(last - first + 1), "Content-Range": `bytes ${first}-${last}/${bytes.byteLength}` },
        body: bytes.subarray(first, last + 1)
      });
    // The last chunk completes the upload and sends the draft.
    const response = index === ranges.length - 1 ? await irreversible(put, `TikTok upload ${publishId}`) : await put();
    if (response.status !== 201 && response.status !== 206) throw new Error(`TikTok chunk ${first}-${last} failed (HTTP ${response.status}): ${await response.text()}`);
  }

  for (let attempt = 1; attempt <= pollAttempts; attempt += 1) {
    let status;
    try {
      status = await tiktokJson(
        await fetchFn(`${API}/v2/post/publish/status/fetch/`, { method: "POST", headers: auth, body: JSON.stringify({ publish_id: publishId }) }),
        "TikTok status"
      );
    } catch {
      // A failed status check says nothing about the upload; keep waiting.
    }
    const state = status?.data?.status;
    if (state === "SEND_TO_USER_INBOX" || state === "PUBLISH_COMPLETE") return { id: publishId, status: state };
    if (state === "FAILED") throw new Error(`TikTok upload ${publishId} failed: ${status.data?.fail_reason ?? "no reason given"}`);
    if (attempt < pollAttempts) await sleep(pollMs);
  }
  // The file is uploaded; TikTok is still processing it. Retrying would send a
  // second draft (and count against 5 pending drafts a day), so report pending.
  return { id: publishId, status: "PENDING", pending: true };
};
