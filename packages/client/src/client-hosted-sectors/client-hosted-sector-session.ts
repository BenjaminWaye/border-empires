// Which server this page is connected to. By default it is the public
// sector. `/?sector=<id>` means a hosted sector: a Sector Contest on its own
// server. A private one is entered with a short-lived membership ticket; an
// open one (the host's default, owner decision 2026-11-30) with none, by
// anyone, guests included (docs/sector-map-plan.md §8).
//
// The socket is created synchronously at page load, before sign-in resolves,
// so "Enter" (client-hosted-sectors-panel.ts) fetches the ticket first, puts
// it in sessionStorage with the server address, and then loads the page with
// ?sector=. This module reads that back.
import { HOSTED_SECTOR_DNS_ZONE } from "@border-empires/shared";

import type { HostedSectorTicket, HostingApi } from "./client-hosted-sectors-api.js";

/** A private sector's session holds its ticket; an open sector's holds only the address. */
export type PrivateSectorSession = { sectorId: string; wsUrl: string; ticket: string; expiresAt: number; open?: never };
export type HostedSectorSession = PrivateSectorSession | { sectorId: string; wsUrl: string; open: true; ticket?: never; expiresAt?: never };

const STORAGE_KEY = "be-hosted-sector";
const ID_PATTERN = /^[a-z0-9-]{1,64}$/;
/** Hosted sector servers live only under this domain; nothing else is ever connected to. */
const HOSTED_SECTOR_HOST_SUFFIX = `.${HOSTED_SECTOR_DNS_ZONE}`;
/** A ticket this close to expiry is replaced before use. */
const TICKET_REFRESH_MARGIN_MS = 60_000;

/** Shown on the season-end screen of a hosted sector in place of the "next contest" count. */
export const HOSTED_SECTOR_ENDED_FINEPRINT = "This hosted sector ran a single Sector Contest. It stays open for a few days to look around.";

/**
 * Hosted sectors are built but not launched: nothing sells or creates them
 * yet. Until the client is built with VITE_HOSTED_SECTORS=1, players see no
 * trace of the feature. Never on in the apps (docs/hosted-sectors-plan.md, Q15).
 */
export const hostedSectorsEnabled = (native: boolean, flag: string | undefined = import.meta.env.VITE_HOSTED_SECTORS as string | undefined): boolean =>
  !native && flag === "1";

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Hosted sectors need an account: a guest (an anonymous Firebase user) counts as signed out. Counting a guest
 * as signed in sent an invite link straight to the hosting service, whose refusal showed as a bare error over
 * the Imperial Sector's landing card (owner, 2026-12-11).
 */
export const signedInWithAccount = (user: { isAnonymous: boolean } | null | undefined): boolean => Boolean(user && !user.isAnonymous);

/** sessionStorage, or undefined where the browser blocks it (reading the property itself can throw). */
export const safeSessionStorage = (): StorageLike | undefined => {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
};

export const hostedSectorIdFromSearch = (search: string): string | undefined => {
  const id = new URLSearchParams(search).get("sector");
  return id && ID_PATTERN.test(id) ? id : undefined;
};

export const hostedInviteCodeFromPath = (pathname: string): string | undefined => {
  const code = /^\/h\/([^/]+)\/?$/.exec(pathname)?.[1];
  return code && ID_PATTERN.test(code) ? code : undefined;
};

/**
 * The address came from our own hosting service, but it decides where the
 * player's sign-in token is sent, so it is checked again here: it must be
 * exactly this sector's own host, on the default port, with no credentials.
 * On a local development page any ws(s) address is allowed, for the fakes.
 */
export const isAllowedHostedSectorWsUrl = (wsUrl: string, pageIsLocal: boolean, sectorId: string): boolean => {
  try {
    const url = new URL(wsUrl);
    if (pageIsLocal) return url.protocol === "ws:" || url.protocol === "wss:";
    return url.protocol === "wss:" && url.hostname === `${sectorId}${HOSTED_SECTOR_HOST_SUFFIX}` && url.port === "" &&
      url.username === "" && url.password === "" && url.pathname === "/ws";
  } catch {
    return false;
  }
};

/** A sector's public board address, from the hosting service: read before entering, so it gets the same host check (no ticket is sent). */
export const isAllowedHostedSectorBoardUrl = (boardUrl: string, pageIsLocal: boolean, sectorId: string): boolean => {
  try {
    const url = new URL(boardUrl);
    if (url.pathname !== "/sector/board" || url.search !== "" || url.username !== "" || url.password !== "") return false;
    if (pageIsLocal) return url.protocol === "http:" || url.protocol === "https:";
    return url.protocol === "https:" && url.hostname === `${sectorId}${HOSTED_SECTOR_HOST_SUFFIX}` && url.port === "";
  } catch {
    return false;
  }
};

/** False when the browser refuses to store it (storage blocked or full). */
export const stashHostedSectorSession = (session: HostedSectorSession, storage: StorageLike | undefined): boolean => {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(session));
    return storage !== undefined;
  } catch {
    return false;
  }
};

export const clearHostedSectorSession = (storage: StorageLike | undefined): void => {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // Nothing stored that could be read back either.
  }
};

export const readHostedSectorSession = (sectorId: string, storage: StorageLike | undefined, pageIsLocal: boolean): HostedSectorSession | undefined => {
  try {
    const parsed = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null") as { sectorId?: unknown; wsUrl?: unknown; ticket?: unknown; expiresAt?: unknown; open?: unknown } | null;
    if (!parsed || parsed.sectorId !== sectorId || typeof parsed.wsUrl !== "string") return undefined;
    if (parsed.open === true) return isAllowedHostedSectorWsUrl(parsed.wsUrl, pageIsLocal, sectorId) ? { sectorId, wsUrl: parsed.wsUrl, open: true } : undefined;
    if (typeof parsed.ticket !== "string" || typeof parsed.expiresAt !== "number") return undefined;
    if (!Number.isFinite(parsed.expiresAt) || !isAllowedHostedSectorWsUrl(parsed.wsUrl, pageIsLocal, sectorId)) return undefined;
    return { sectorId, wsUrl: parsed.wsUrl, ticket: parsed.ticket, expiresAt: parsed.expiresAt };
  } catch {
    return undefined;
  }
};

// Set once by createClientSocketSetup at page load; the page never switches server without a reload.
let active: HostedSectorSession | undefined;

export const setActiveHostedSectorSession = (session: HostedSectorSession | undefined): void => {
  active = session;
};

export const activeHostedSectorId = (): string | undefined => active?.sectorId;
/** The hosted sector server this page plays on, for HTTP calls to that server (its Sector board). */
export const activeHostedSectorWsUrl = (): string | undefined => active?.wsUrl;

/**
 * Supplies the ticket for each AUTH. Every connect and reconnect goes through
 * the socket authenticator, and a ticket lasts ten minutes, so a new one is
 * fetched when the held one is close to expiry or the server refused it.
 */
export const createSectorTicketProvider = (deps: {
  session: PrivateSectorSession;
  issueTicket: HostingApi["issueTicket"];
  now?: () => number;
  onTicket?: (ticket: HostedSectorTicket) => void;
}): ((forceRefresh: boolean) => Promise<string | undefined>) => {
  const now = deps.now ?? (() => Date.now());
  let held = { ticket: deps.session.ticket, expiresAt: deps.session.expiresAt };
  return async (forceRefresh) => {
    if (!forceRefresh && held.expiresAt - now() > TICKET_REFRESH_MARGIN_MS) return held.ticket;
    const issued = await deps.issueTicket(deps.session.sectorId);
    // No ticket (removed from the sector, or it has closed): AUTH goes without one and the server refuses it.
    if (!issued.ok) return undefined;
    held = { ticket: issued.ticket, expiresAt: issued.expiresAt };
    deps.onTicket?.(issued);
    return held.ticket;
  };
};

/** The provider for the page's own hosted sector, or undefined on the public sector. */
export const createActiveSectorTicketProvider = (deps: { issueTicket: HostingApi["issueTicket"]; storage?: StorageLike | undefined }): ((forceRefresh: boolean) => Promise<string | undefined>) | undefined => {
  // An open sector asks for no ticket.
  if (!active || active.open) return undefined;
  const session = active;
  return createSectorTicketProvider({
    session,
    issueTicket: deps.issueTicket,
    // Kept in step so a reload within the ticket's life needs no round trip.
    onTicket: (ticket) => { if (deps.storage) stashHostedSectorSession({ sectorId: session.sectorId, wsUrl: session.wsUrl, ticket: ticket.ticket, expiresAt: ticket.expiresAt }, deps.storage); }
  });
};

/**
 * Lands on an open sector: no ticket, so no call to the hosting service and
 * no sign-in needed first (guests may land too). The address comes from the
 * public listing and gets the same host check as a ticket's. False, and
 * nothing done, when the address is refused or the browser will not store it.
 */
export const enterOpenSector = (
  sector: { sectorId: string; wsUrl: string },
  deps: { storage: StorageLike | undefined; pageIsLocal: boolean; navigate: (path: string) => void }
): boolean => {
  if (!ID_PATTERN.test(sector.sectorId) || !isAllowedHostedSectorWsUrl(sector.wsUrl, deps.pageIsLocal, sector.sectorId)) return false;
  if (!stashHostedSectorSession({ sectorId: sector.sectorId, wsUrl: sector.wsUrl, open: true }, deps.storage)) return false;
  deps.navigate(`/?sector=${encodeURIComponent(sector.sectorId)}`);
  return true;
};

/**
 * A hosted sector that refuses this account (removed, closed, or the ticket
 * could not be renewed) answers SECTOR_TICKET_REJECTED. Retrying cannot help,
 * so the page forgets the sector and goes back to the public one.
 */
export const leaveHostedSectorWhenRefused = (deps: {
  ws: { addEventListener: (type: "message", listener: (event: MessageEvent) => void) => void };
  storage: StorageLike | undefined;
  navigate: (path: string) => void;
}): void => {
  deps.ws.addEventListener("message", (event) => {
    if (typeof event.data !== "string" || !event.data.includes("SECTOR_TICKET_REJECTED")) return;
    try {
      const message = JSON.parse(event.data) as { type?: unknown; code?: unknown };
      if (message.type !== "ERROR" || message.code !== "SECTOR_TICKET_REJECTED") return;
    } catch {
      return;
    }
    clearHostedSectorSession(deps.storage);
    deps.navigate("/");
  });
};
