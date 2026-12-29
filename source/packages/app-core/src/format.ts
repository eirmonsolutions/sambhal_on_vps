const fmt = (iso: string, o: Intl.DateTimeFormatOptions, timeZone?: string) =>
  new Intl.DateTimeFormat('en-IN', { ...o, ...(timeZone ? { timeZone } : {}) }).format(new Date(iso));

export const clock = (iso: string, zone?: string) => fmt(iso, { hour: 'numeric', minute: '2-digit' }, zone);

const dayKey = (d: Date, timeZone?: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(d);

export function day(iso: string, zone?: string): string {
  const diff = Math.round(
    (Date.parse(dayKey(new Date(iso), zone)) - Date.parse(dayKey(new Date(), zone))) / 86_400_000,
  );
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return fmt(iso, { weekday: 'short', day: 'numeric', month: 'short' }, zone);
}
export const when = (iso: string, zone?: string) => `${day(iso, zone)}, ${clock(iso, zone)}`;
/** A calendar date (YYYY-MM-DD) belongs to no timezone. */
export const date = (ymd: string) => fmt(`${ymd.slice(0, 10)}T00:00:00Z`, { day: 'numeric', month: 'short', year: 'numeric' }, 'UTC');
export const month = (ymd: string) => fmt(`${ymd.slice(0, 7)}-01T00:00:00Z`, { month: 'long', year: 'numeric' }, 'UTC');
export const inr = (n: number) => `₹${new Intl.NumberFormat('en-IN').format(n)}`;
export const words = (s: string) => { const t = s.replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
export const firstName = (s: string) => s.split(' ')[0] ?? s;
