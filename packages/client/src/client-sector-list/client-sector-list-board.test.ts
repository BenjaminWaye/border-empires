import { describe, expect, it } from "vitest";
import { buildSectorListRows, parseSectorBoard, type SectorBoard } from "./client-sector-list.js";
import { HOSTED_SECTOR_DNS_ZONE } from "@border-empires/shared";
import { isAllowedHostedSectorBoardUrl } from "../client-hosted-sectors/client-hosted-sector-session.js";

// The Sector Map's card (docs/sector-map-plan.md §4.1) reads each sector's own board:
// start time, contest id and the top-5 standings (PR 3062).
const board = (overrides: Partial<SectorBoard> = {}): SectorBoard => ({ status: "active", houses: 3, maxHouses: 40, full: false, noLandingSite: false, ...overrides });

describe("sector board for the Sector Map", () => {
  it("reads the contest id, start time and top-5 standings", () => {
    const parsed = parseSectorBoard({
      ok: true, status: "active", houses: 2, maxHouses: 40, full: false, noLandingSite: false, waitingCount: 0,
      seasonId: "season-9", startedAt: 1_000,
      standings: [{ rank: 2, name: "House Kell", score: 50 }, { rank: 1, name: "House Vaer", score: 90 }, { rank: "x", name: "bad", score: 1 }]
    });
    expect(parsed).toMatchObject({ seasonId: "season-9", startedAt: 1_000, standings: [{ rank: 1, name: "House Vaer", score: 90 }, { rank: 2, name: "House Kell", score: 50 }] });
  });

  it("keeps at most five standings and trims long names", () => {
    const standings = Array.from({ length: 8 }, (_, index) => ({ rank: index + 1, name: "N".repeat(200), score: 10 }));
    const parsed = parseSectorBoard({ ok: true, status: "active", houses: 1, maxHouses: 40, full: false, standings });
    expect(parsed?.standings).toHaveLength(5);
    expect(parsed?.standings?.[0]?.name).toHaveLength(64);
  });

  it("leaves out a start time that is missing or not positive", () => {
    expect(parseSectorBoard({ ok: true, status: "pending", houses: 0, maxHouses: 40, full: false, startedAt: 0 })).not.toHaveProperty("startedAt");
  });

  it("gives another hosted sector a full row from its own board, so a full one is greyed out", () => {
    const rows = buildSectorListRows({
      publicBoard: board(),
      hostedSectors: [{ sectorId: "s1", state: "open", title: "Islands, standard map" }],
      hostedBoards: new Map([["s1", board({ full: true, houses: 40, startedAt: 5 })]])
    });
    expect(rows[1]).toMatchObject({ key: "hosted:s1", here: false, full: true, action: "none", board: { startedAt: 5 } });
  });

  it("keeps the plain row for a hosted sector whose board could not be read", () => {
    const rows = buildSectorListRows({ publicBoard: board(), hostedSectors: [{ sectorId: "s1", state: "open", title: "Islands" }] });
    expect(rows[1]).toMatchObject({ action: "enter-hosted", detail: "Your hosted sector" });
    expect(rows[1]).not.toHaveProperty("board");
  });
});

describe("hosted board address", () => {
  it("is read only from the sector's own host, over https, at /sector/board", () => {
    const host = `s1.${HOSTED_SECTOR_DNS_ZONE}`;
    expect(isAllowedHostedSectorBoardUrl(`https://${host}/sector/board`, false, "s1")).toBe(true);
    expect(isAllowedHostedSectorBoardUrl(`https://${host}/sector/board`, false, "s2")).toBe(false);
    expect(isAllowedHostedSectorBoardUrl("https://evil.example.com/sector/board", false, "s1")).toBe(false);
    expect(isAllowedHostedSectorBoardUrl(`http://${host}/sector/board`, false, "s1")).toBe(false);
    expect(isAllowedHostedSectorBoardUrl(`https://${host}:8443/sector/board`, false, "s1")).toBe(false);
    expect(isAllowedHostedSectorBoardUrl(`https://${host}/other`, false, "s1")).toBe(false);
    expect(isAllowedHostedSectorBoardUrl("not a url", false, "s1")).toBe(false);
    expect(isAllowedHostedSectorBoardUrl("http://localhost:8787/sector/board", true, "s1")).toBe(true);
  });
});
