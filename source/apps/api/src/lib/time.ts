import { DateTime } from 'luxon';

/** Start of today in a given IANA zone, as an absolute instant. */
export const startOfDayIn = (zone: string, now = new Date()): Date =>
  DateTime.fromJSDate(now).setZone(zone).startOf('day').toJSDate();

export const endOfDayIn = (zone: string, now = new Date()): Date =>
  DateTime.fromJSDate(now).setZone(zone).endOf('day').toJSDate();

export const startOfMonth = (d: Date, zone = 'Asia/Kolkata'): Date =>
  DateTime.fromJSDate(d).setZone(zone).startOf('month').toJSDate();

/** 'YYYY-MM-01' for the month a date falls in, used as the reports key. */
export const monthKey = (d: Date, zone = 'Asia/Kolkata'): string =>
  DateTime.fromJSDate(d).setZone(zone).startOf('month').toISODate()!;

export const localTime = (d: Date, zone: string): string =>
  DateTime.fromJSDate(d).setZone(zone).toFormat('h:mm a').toLowerCase();

export const ageFrom = (dob: string | null): number | null =>
  dob ? Math.floor(DateTime.fromISO(dob).diffNow('years').years * -1) : null;
