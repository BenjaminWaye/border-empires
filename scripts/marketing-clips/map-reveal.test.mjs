import test from "node:test";
import assert from "node:assert/strict";

import { revealInPage as imported } from "./map-reveal.mjs";

// Playwright sends the function to the page as source text, so it must not use
// anything from its module: rebuild it from its source, as the page sees it.
const revealInPage = new Function(`return (${imported.toString()})`)();

// A stand-in for the client's settings panel: it renders only the open
// sub-page, as settingsPanelHtml does, and lists Admin on the hub only for
// the fog admin.
const fakeSettings = ({ admin, serverConfirms = true, adminAfterMs = 0 }) => {
  const state = { subPage: null, revealEnabled: false, fogOff: false, admin: admin && adminAfterMs === 0 };
  if (admin && adminAfterMs > 0) setTimeout(() => (state.admin = true), adminAfterMs);
  const el = (text, onClick) => ({ textContent: text, click: onClick });
  const queries = {
    "[data-settings-back]": () => (state.subPage ? el("Back", () => (state.subPage = null)) : null),
    '[data-settings-nav="admin"]': () => (!state.subPage && state.admin ? el("Admin", () => (state.subPage = "admin")) : null),
    "[data-map-reveal]": () =>
      state.subPage === "admin"
        ? el(state.revealEnabled ? "Restore Fog" : "Reveal Full Map", () => {
            state.revealEnabled = !state.revealEnabled;
            if (serverConfirms) setTimeout(() => (state.fogOff = state.revealEnabled), 5);
          })
        : null,
    ".auth-map-reveal p": () =>
      state.subPage === "admin" ? el(state.fogOff ? "Map reveal is on for this browser." : "Map reveal is off.") : null
  };
  return { state, document: { querySelector: (selector) => queries[selector]?.() ?? null } };
};

const withDocument = async (doc, run) => {
  const previous = globalThis.document;
  globalThis.document = doc;
  try {
    return await run();
  } finally {
    globalThis.document = previous;
  }
};

test("map reveal opens Settings > Admin to find the button, then returns to the hub", async () => {
  const page = fakeSettings({ admin: true });
  const result = await withDocument(page.document, () => revealInPage(1_000));
  assert.equal(result, "on");
  assert.equal(page.state.fogOff, true);
  assert.equal(page.state.subPage, null);
});

test("map reveal reports unavailable when the account has no Admin page", async () => {
  const page = fakeSettings({ admin: false });
  assert.equal(await withDocument(page.document, () => revealInPage(1_000, 300)), "unavailable");
});

test("map reveal reports off when the server never confirms, and still leaves Admin", async () => {
  const page = fakeSettings({ admin: true, serverConfirms: false });
  assert.equal(await withDocument(page.document, () => revealInPage(300)), "off");
  assert.equal(page.state.subPage, null);
});

test("map reveal from another settings page goes back to the hub first", async () => {
  const page = fakeSettings({ admin: true });
  page.state.subPage = "gameplay";
  assert.equal(await withDocument(page.document, () => revealInPage(1_000)), "on");
});

test("map reveal waits for admin status that arrives after the map is up", async () => {
  const page = fakeSettings({ admin: true, adminAfterMs: 400 });
  assert.equal(await withDocument(page.document, () => revealInPage(1_000, 2_000)), "on");
});
