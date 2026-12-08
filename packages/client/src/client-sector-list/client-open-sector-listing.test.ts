// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readHostedSectorSession } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { handleOpenSectorEntryClick, mountOpenSectorEntry } from "./client-open-sector-entry.js";
import { fetchOpenSectorListing, OPEN_SECTOR_LISTING_LIMIT, parseOpenSectorListing } from "./client-open-sector-listing.js";

const item = (overrides: Record<string, unknown> = {}) => ({
  sectorId: "s-open",
  mapSize: "standard",
  mapStyle: "islands",
  status: "active",
  seasonId: "hosted-season-1",
  houses: 4,
  maxHouses: 40,
  aiHouses: 50,
  full: false,
  noLandingSite: false,
  startedAt: 1_000,
  leaderTiles: 300,
  wsUrl: "ws://127.0.0.1:4001/ws",
  ...overrides
});

afterEach(() => {
  document.body.innerHTML = "";
  window.sessionStorage.clear();
});

describe("the open sector listing", () => {
  it("reads each sector's board and address", () => {
    expect(parseOpenSectorListing({ ok: true, items: [item()], total: 1 }, true)).toEqual([{
      sectorId: "s-open",
      title: "Islands, standard map",
      wsUrl: "ws://127.0.0.1:4001/ws",
      board: { status: "active", houses: 4, maxHouses: 40, full: false, noLandingSite: false, aiHouses: 50, seasonId: "hosted-season-1", startedAt: 1_000, leaderTiles: 300 }
    }]);
  });

  it("drops a sector whose address is not its own host, a map this build cannot draw, malformed ones and repeats", () => {
    const parsed = parseOpenSectorListing({ items: [
      item({ sectorId: "a", wsUrl: "wss://evil.example.com/ws" }),
      item({ sectorId: "b", mapSize: "small" }),
      item({ sectorId: "c", houses: "4" }),
      item({ sectorId: "BAD ID" }),
      item({ sectorId: "d" }),
      item({ sectorId: "d" }),
      "nonsense"
    ] }, false);
    // Off a local page, only wss://<id>.<sector zone>/ws is accepted, so "d" with a loopback address goes too.
    expect(parsed).toEqual([]);
    expect(parseOpenSectorListing({ items: [item({ sectorId: "d" }), item({ sectorId: "d" }), item({ sectorId: "b", mapSize: "small" })] }, true).map((sector) => sector.sectorId)).toEqual(["d"]);
  });

  it("reads at most one full page", () => {
    const items = Array.from({ length: OPEN_SECTOR_LISTING_LIMIT + 5 }, (_, index) => item({ sectorId: `s-${index}` }));
    expect(parseOpenSectorListing({ items }, true)).toHaveLength(OPEN_SECTOR_LISTING_LIMIT);
  });

  it("asks for the whole map in one request, and gives an empty list when the hosting service fails", async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ ok: true, items: [item()] }), { status: 200 }));
    await expect(fetchOpenSectorListing({ apiOrigin: "http://127.0.0.1:3000", pageIsLocal: true, fetchImpl })).resolves.toHaveLength(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(`http://127.0.0.1:3000/hosting/listing?limit=${OPEN_SECTOR_LISTING_LIMIT}`);
    const failing = vi.fn(async () => new Response("nope", { status: 503 }));
    await expect(fetchOpenSectorListing({ apiOrigin: "http://127.0.0.1:3000", pageIsLocal: true, fetchImpl: failing })).resolves.toEqual([]);
    const throwing = vi.fn(async () => { throw new Error("offline"); });
    await expect(fetchOpenSectorListing({ apiOrigin: "http://127.0.0.1:3000", pageIsLocal: true, fetchImpl: throwing })).resolves.toEqual([]);
  });
});

describe("entering an open sector from its button", () => {
  it("stores the address without a ticket and loads the sector's page", () => {
    document.body.innerHTML = '<button data-sector-enter-open="s-open" data-sector-ws="ws://127.0.0.1:4001/ws"><span>Land here</span></button>';
    const navigate = vi.fn();
    const entered = handleOpenSectorEntryClick(document.querySelector("span"), { storage: window.sessionStorage, pageIsLocal: true, navigate });
    expect(entered).toBe(true);
    expect(navigate).toHaveBeenCalledWith("/?sector=s-open");
    expect(readHostedSectorSession("s-open", window.sessionStorage, true)).toEqual({ sectorId: "s-open", wsUrl: "ws://127.0.0.1:4001/ws", open: true });
  });

  it("refuses an address that is not the sector's own host", () => {
    document.body.innerHTML = '<button data-sector-enter-open="s-open" data-sector-ws="wss://evil.example.com/ws">Enter</button>';
    const navigate = vi.fn();
    expect(handleOpenSectorEntryClick(document.querySelector("button"), { storage: window.sessionStorage, pageIsLocal: false, navigate })).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("open sector entry with a ticket", () => {
  it("goes through the ticket when the service asks for one, and straight to the server when it does not", async () => {
    document.body.innerHTML = `<button data-sector-enter-open="open-1" data-sector-ws="ws://localhost:9999/ws">Go</button>`;
    const navigate = vi.fn();
    const enterWithTicket = vi.fn(async () => true);
    mountOpenSectorEntry({ storage: window.sessionStorage, pageIsLocal: true, navigate, enterWithTicket });
    document.querySelector("button")!.click();
    await vi.waitFor(() => expect(enterWithTicket).toHaveBeenCalledWith("open-1"));
    expect(navigate).not.toHaveBeenCalled();
    enterWithTicket.mockResolvedValueOnce(false);
    document.querySelector("button")!.click();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalled());
  });
});
