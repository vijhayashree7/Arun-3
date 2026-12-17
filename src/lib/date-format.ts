// Shared date formatting for the report surfaces (Report History, Companies,
// dashboard report rows). Indian date format DD/MM/YYYY, computed from the
// UTC parts of the stored value.
//
// Inspection dates are saved as date-only values ("YYYY-MM-DD"), which JS
// parses as UTC midnight. Formatting via the UTC getters therefore always
// prints the calendar date that was picked — the displayed date can never
// shift to the previous or next day depending on the viewer's timezone
// (unlike toLocaleDateString, which converts to the local zone first).
// Sorting never uses this string: sorts compare the parsed timestamps.

export function formatDateIndian(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const year = d.getUTCFullYear();
  return `${day}/${month}/${year}`;
}

/** Sort timestamp for a report date: the inspection date when present,
    falling back to the creation date (never null — missing/unparseable
    dates yield 0 so they sort oldest without breaking the comparator). */
export function reportSortTs(inspectionDate: string | null | undefined, createdAt?: string | null): number {
  return Date.parse(inspectionDate ?? "") || Date.parse(createdAt ?? "") || 0;
}

/** Indian date + time for report workflow timestamps (submitted / approved /
    updated): DD/MM/YYYY, HH:MM (24-hour) — the date part never shifts with
    the viewer's timezone (UTC parts, same reasoning as formatDateIndian). */
export function formatDateTimeIndian(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${formatDateIndian(value)}, ${hh}:${mm}`;
}

