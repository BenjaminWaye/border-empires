// Season-victory labels arrive from the server with bare integers ("Need 55979 realm-controlled land tiles",
// "Need at least 1000 gross coin/day"). They are built in several server modules (game-domain, gateway,
// simulation), so the client groups the digits where it shows them (UI review 2026-12-03).
//
// No lookbehind: the iOS app supports iOS 15, and Safari before 16.4 throws on `(?<!...)` when the module loads.
// A run counts when it is not part of a decimal or an already-grouped number: the character before it is not a
// digit, "." or ",", and after it comes neither a digit nor a ",<digit>" group.
const BARE_INTEGER = /(^|[^\d.,])(\d{4,})(?!\d|,\d)/g;

/** Groups a digit string by threes, on the string itself (no Number round-trip, so no precision loss). */
const groupDigits = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** "55979" -> "55,979" inside a label; decimals keep their fraction ("1234.5" -> "1,234.5"), short numbers stay. */
export const readableVictoryLabel = (label: string | undefined): string =>
  (label ?? "").replace(BARE_INTEGER, (_match, before: string, digits: string) => `${before}${groupDigits(digits)}`);
