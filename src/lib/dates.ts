const ZONE = "Asia/Kolkata";

export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: ZONE, day: "numeric", month: "long", year: "numeric" })
    .format(new Date(iso));

export const formatTime = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: ZONE, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
    .format(new Date(iso));

/** YYYY-MM-DD in India, the format that date inputs use. */
export const toDateInput = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(iso));

/** The last second of a day in India, or null if the date is not valid. */
export function endOfDayInIndia(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const end = new Date(`${date}T23:59:59+05:30`);
  return Number.isNaN(end.getTime()) ? null : end.toISOString();
}
