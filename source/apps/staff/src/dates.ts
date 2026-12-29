/** Typed dates, checked properly: 2026-02-31 is refused rather than rolled into March. */
export function parseDate(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const ymd = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  const d = new Date(`${ymd}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(ymd) ? ymd : null;
}
export function parseTime(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2}):(\d{2})$/);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, '0')}:${m[2]}` : null;
}
/** Care happens in India, so staff screens show India time even on a phone set to another zone. */
export const INDIA = 'Asia/Kolkata';
/** Appointments happen in India, whatever the phone's clock is set to. */
export const inIndia = (ymd: string, hhmm: string) => new Date(`${ymd}T${hhmm}:00+05:30`);
