/**
 * Pure-TypeScript RFC 4180 CSV serializer with spreadsheet formula-injection neutralization.
 * Neutralizes cells starting with =, +, -, @, \t, \r (including whitespace/control-char prefixes).
 */

const FORMULA_TRIGGER_RE = /^[\s\u0000-\u001f]*[=+\-@]|^[\t\r]/;
const NEEDS_QUOTING_RE = /[",\r\n]/;

export function escapeCsvCell(value: unknown): string {
  const raw =
    value === null || value === undefined ? "" : String(value);
  const safe = FORMULA_TRIGGER_RE.test(raw) ? `'${raw}` : raw;
  if (NEEDS_QUOTING_RE.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function serializeCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): string {
  const lines: string[] = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
