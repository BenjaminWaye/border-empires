import { describe, expect, it } from "vitest";

import { sectorBoardUrl, sectorWsUrl } from "./sector-address.js";

describe("sector addresses", () => {
  it("reaches a real sector over TLS", () => {
    expect(sectorBoardUrl("s-abc.borderempires-sectors.com")).toBe("https://s-abc.borderempires-sectors.com/sector/board");
    expect(sectorWsUrl("s-abc.borderempires-sectors.com")).toBe("wss://s-abc.borderempires-sectors.com/ws");
  });

  it("reaches a sector on this machine without TLS, and only a loopback host", () => {
    expect(sectorBoardUrl("127.0.0.1:3201")).toBe("http://127.0.0.1:3201/sector/board");
    expect(sectorWsUrl("localhost:3201")).toBe("ws://localhost:3201/ws");
    expect(sectorWsUrl("localhost.evil.com")).toBe("wss://localhost.evil.com/ws");
  });
});
