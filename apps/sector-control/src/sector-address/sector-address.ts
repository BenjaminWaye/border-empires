// Where a sector server answers, from the host name its server provider gave.
// Real sectors are always reached over TLS at <sector id>.<zone>. A loopback
// host (a sector run on this machine for local development) has no
// certificate, so it is reached over plain HTTP and WebSocket instead.
const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

const isLoopback = (hostname: string): boolean => LOOPBACK_HOST.test(hostname);

/** The sector's public board, read without a ticket. */
export const sectorBoardUrl = (hostname: string): string => `${isLoopback(hostname) ? "http" : "https"}://${hostname}/sector/board`;

/** The sector's game socket. */
export const sectorWsUrl = (hostname: string): string => `${isLoopback(hostname) ? "ws" : "wss"}://${hostname}/ws`;
