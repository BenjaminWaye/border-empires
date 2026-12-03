// Season-victory labels arrive from the server with bare integers ("Need 55979 realm-controlled land tiles",
// "Need at least 1000 gross coin/day"). They are built in several server modules (game-domain, gateway,
// simulation), so the client groups the digits where it shows them (UI review 2026-12-03).

const BARE_INTEGER = /(?<![\d.,])\d{4,}(?![\d,])/g;

/** "55979" -> "55,979" inside a label; decimals keep their fraction ("1234.5" -> "1,234.5"), short numbers stay. */
export const readableVictoryLabel = (label: string | undefined): string =>
  (label ?? "").replace(BARE_INTEGER, (digits) => Number(digits).toLocaleString("en-US"));
