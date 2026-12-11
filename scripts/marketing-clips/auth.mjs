// One-time sign-in for automatic posting. Writes tokens to the secrets file
// (default ~/.be-clips-secrets.json, owner-only), never to the repo.
//
//   pnpm clips:auth meta     # Facebook Page + Instagram (paste a token from Graph API Explorer)
//   pnpm clips:auth tiktok   # TikTok inbox uploads (sign in in the browser, paste the address back)
//
// Values not given as flags are asked for, so app secrets stay out of shell history.
// Setup steps: docs/marketing-clips.md, "Stage 2".
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";

import { GRAPH_VERSION, graphJson } from "./meta-publish.mjs";
import { DEFAULT_SECRETS, readSecrets, writeSecrets } from "./post-store.mjs";
import { exchangeTikTokCode, tiktokAuthorizeUrl } from "./tiktok-publish.mjs";

const FLAGS = { "--app-id": "appId", "--app-secret": "appSecret", "--user-token": "userToken", "--page": "page", "--client-key": "clientKey", "--client-secret": "clientSecret", "--redirect-uri": "redirectUri", "--secrets": "secrets" };

export const parseArgs = (argv) => {
  const [platform, ...rest] = argv;
  if (platform !== "meta" && platform !== "tiktok") throw new Error("usage: clips:auth meta|tiktok [--flag value ...]");
  const options = { platform, secrets: DEFAULT_SECRETS };
  for (let index = 0; index < rest.length; index += 2) {
    const key = FLAGS[rest[index]];
    const value = rest[index + 1];
    if (!key) throw new Error(`unknown option ${rest[index]}`);
    if (value === undefined) throw new Error(`${rest[index]} needs a value`);
    options[key] = key === "secrets" ? resolve(value) : value;
  }
  return options;
};

/** The Page to post to: by id or exact name; the only Page if there is one. */
export const choosePage = (pages, wanted) => {
  if (wanted) {
    const page = pages.find((candidate) => candidate.id === wanted || candidate.name === wanted);
    if (!page) throw new Error(`no Page "${wanted}" among: ${pages.map((candidate) => `${candidate.name} (${candidate.id})`).join(", ")}`);
    return page;
  }
  if (pages.length === 1) return pages[0];
  throw new Error(`pick a Page with --page: ${pages.map((candidate) => `${candidate.name} (${candidate.id})`).join(", ") || "this token sees no Pages"}`);
};

/** Reads the code and state from the address TikTok redirected to. */
export const codeFromRedirect = (address, expectedState) => {
  const url = new URL(address.trim());
  const error = url.searchParams.get("error");
  if (error) throw new Error(`TikTok refused: ${error} ${url.searchParams.get("error_description") ?? ""}`.trim());
  if (url.searchParams.get("state") !== expectedState) throw new Error("state does not match: paste the address from this sign-in, not an older one");
  const code = url.searchParams.get("code");
  if (!code) throw new Error("no code in that address");
  return code;
};

const metaAuth = async (options, ask, fetchFn) => {
  const appId = options.appId ?? (await ask("Meta app ID: "));
  const appSecret = options.appSecret ?? (await ask("Meta app secret: "));
  const userToken = options.userToken ?? (await ask("User access token from Graph API Explorer: "));
  const graph = `https://graph.facebook.com/${GRAPH_VERSION}`;
  const longLived = await graphJson(
    await fetchFn(`${graph}/oauth/access_token?${new URLSearchParams({ grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: userToken })}`),
    "long-lived token exchange"
  );
  // A Page token fetched with a long-lived user token does not expire.
  const accounts = await graphJson(
    await fetchFn(`${graph}/me/accounts?${new URLSearchParams({ fields: "id,name,access_token,instagram_business_account", access_token: longLived.access_token })}`),
    "Page list"
  );
  const page = choosePage(accounts.data ?? [], options.page);
  const igUserId = page.instagram_business_account?.id;
  return { pageId: page.id, pageName: page.name, pageToken: page.access_token, ...(igUserId ? { igUserId } : {}), savedAt: new Date().toISOString() };
};

const tiktokAuth = async (options, ask, fetchFn) => {
  const clientKey = options.clientKey ?? (await ask("TikTok client key: "));
  const clientSecret = options.clientSecret ?? (await ask("TikTok client secret: "));
  const redirectUri = options.redirectUri ?? (await ask("Redirect URI registered in the TikTok app (https://...): "));
  const state = randomBytes(12).toString("hex");
  console.log(`\nOpen this address, sign in to the Border Empires TikTok account and allow access:\n\n${tiktokAuthorizeUrl({ clientKey, redirectUri, state })}\n`);
  const code = codeFromRedirect(await ask("Paste the full address the browser ended on (the page itself may not load): "), state);
  const tokens = await exchangeTikTokCode(fetchFn, { clientKey, clientSecret, code, redirectUri });
  if (!String(tokens.scope ?? "").includes("video.upload")) throw new Error(`TikTok granted "${tokens.scope}", without video.upload: allow uploads when signing in`);
  const refreshExpiresAt = tokens.refresh_expires_in ? new Date(Date.now() + tokens.refresh_expires_in * 1000).toISOString() : undefined;
  return { clientKey, clientSecret, refreshToken: tokens.refresh_token, openId: tokens.open_id, refreshedAt: new Date().toISOString(), ...(refreshExpiresAt ? { refreshExpiresAt } : {}) };
};

/**
 * Signs in and saves the entry. The secrets file is read again at write time,
 * so a meta and a tiktok sign-in running side by side (minutes of prompts
 * each) keep each other's entry. There is no lock: the last few milliseconds
 * of read-merge-write can still race. It is also read once at the start, so a
 * corrupt file fails before the prompts rather than after a spent sign-in.
 */
export const runAuth = async (options, { ask, fetch: fetchFn, log = console.log }) => {
  readSecrets(options.secrets);
  if (options.platform === "meta") {
    const meta = await metaAuth(options, ask, fetchFn);
    writeSecrets(options.secrets, { ...readSecrets(options.secrets), meta });
    log(`Facebook Page: ${meta.pageName} (${meta.pageId})`);
    log(meta.igUserId ? `Instagram account: ${meta.igUserId}` : "No Instagram professional account is linked to this Page: Instagram posting is off.");
  } else {
    const tiktok = await tiktokAuth(options, ask, fetchFn);
    writeSecrets(options.secrets, { ...readSecrets(options.secrets), tiktok });
    log(`TikTok connected${tiktok.refreshExpiresAt ? `; sign-in valid until ${tiktok.refreshExpiresAt.slice(0, 10)}` : ""}. Each daily run warns when fewer than 30 days are left.`);
  }
  log(`saved to ${options.secrets}`);
};

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (question) => (await prompt.question(question)).trim();
  try {
    await runAuth(options, { ask, fetch });
  } finally {
    prompt.close();
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
