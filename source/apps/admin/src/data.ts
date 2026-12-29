import { clock, date, day } from '@sambhal/app-core';

export type FamilyRow = {
  id: string; elder_name: string; city: string; status: 'active' | 'paused' | 'ended'; created_at: string;
  owner_name: string | null; owner_phone: string | null; coordinator_id: string | null; coordinator_name: string | null;
  plan_code: string | null; plan_name: string | null; open_requests: number; overdue_tasks: number; incident_id: string | null;
};
export type StaffRow = {
  id: string; full_name: string; phone_e164: string; is_desk: boolean; is_admin: boolean; disabled_at: string | null;
  created_at: string; last_active_at: string | null; families: { id: string; elder_name: string }[];
};
export type RequestRow = {
  id: string; circle_id: string; elder_name: string; category: string; body: string; urgency: 'normal' | 'soon' | 'urgent'; status: string;
  wanted_by: string | null; created_at: string; raised_by: string; coordinator_name: string | null; latest_note: string | null;
};
export type IncidentRow = {
  id: string; circle_id: string; elder_name: string; city: string; opened_at: string; source: string; status: string; acknowledged_at: string | null;
  outcome: string | null; closed_at: string | null; opened_by: string; acknowledged_by: string | null;
  events: { at: string; event: string; actor: string; detail: string | null; by: string | null }[];
};
export type Overview = {
  counts: { active_families: number; active_staff: number; open_requests: number; live_incidents: number };
  incidents: IncidentRow[]; unassigned: FamilyRow[]; overdue: FamilyRow[]; requests: RequestRow[];
};
export type FamilyDetail = {
  family: FamilyRow & { elder_dob: string | null; address: string | null; timezone: string; billing_ccy: string | null; plan_started_on: string | null; renews_on: string | null };
  people: { user_id: string; role: 'owner' | 'member' | 'elder'; relationship: string | null; full_name: string; phone_e164: string; timezone: string; last_active_at: string | null }[];
  invites: { id: string; full_name: string; phone_e164: string; role: string; relationship: string | null }[];
  coordinators: { full_name: string; started_at: string; ended_at: string | null }[];
  tasks: { id: string; area: string; title: string; detail: string | null; due_on: string | null; status: string; amount_inr: number | null }[];
  requests: { id: string; category: string; body: string; urgency: string; status: string; created_at: string; raised_by: string }[];
  incidents: IncidentRow[];
  updates: { id: string; kind: string; title: string; body: string | null; occurred_at: string; author: string }[];
  appointments: { id: string; kind: string; title: string; clinician: string | null; facility: string | null; scheduled_for: string; status: string; summary: string | null }[];
  vitals: { id: string; measured_at: string; systolic: number | null; diastolic: number | null; pulse: number | null; weight_kg: number | null; fasting_sugar: number | null; note: string | null }[];
  medications: { id: string; name: string; dose: string; schedule: { time: string; label: string }[] }[];
  invoices: { id: string; period_start: string; period_end: string; amount_inr: number; amount_billed: number | null; billed_ccy: string; status: string; issued_on: string }[];
  messages: { id: string; body: string | null; has_media: boolean; created_at: string; sender: string; from_staff: boolean }[];
  reports: { id: string; month: string; published_at: string | null; narrative: string }[];
};
export type ActivityRow = { id: number; at: string; action: string; entity: string | null; diff: Record<string, unknown> | null; circle_id: string | null; actor: string | null; elder_name: string | null };

/** The office works in India, so every time in the panel is India time. */
export const at = (iso: string) => {
  const d = day(iso, 'Asia/Kolkata');
  const old = Date.now() - Date.parse(iso) > 300 * 86_400_000;
  return old ? date(iso) : `${d}, ${clock(iso, 'Asia/Kolkata')}`;
};
export const money = (n: number, ccy: string) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: ccy, maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);

export const statusTone = (s: string): '' | 'red' | 'gold' | 'green' | 'grey' =>
  ({ needs_family: 'gold', done: 'green', paid: 'green', active: 'green', due: 'gold', paused: 'gold', ended: 'grey', cancelled: 'grey', resolved: 'green', open: 'red', on_site: 'red', hospital: 'red' } as const)[s] ?? '';
export const LIVE = ['open', 'on_site', 'hospital'];
export const incidentWord = (s: string, pickedUp = true) => ({ open: pickedUp ? 'Help on the way' : 'Waiting for the desk', on_site: 'Help has arrived', hospital: 'At hospital', resolved: 'Resolved', cancelled: 'Cancelled' }[s] ?? s);

export const ZONES: [string, string][] = [
  ['Asia/Kolkata', 'India'], ['Australia/Melbourne', 'Australia — Melbourne'], ['Australia/Sydney', 'Australia — Sydney'], ['Australia/Brisbane', 'Australia — Brisbane'],
  ['Australia/Adelaide', 'Australia — Adelaide'], ['Australia/Perth', 'Australia — Perth'], ['America/Toronto', 'Canada — Toronto'], ['America/Winnipeg', 'Canada — Winnipeg'],
  ['America/Edmonton', 'Canada — Calgary, Edmonton'], ['America/Vancouver', 'Canada — Vancouver'], ['America/New_York', 'USA — Eastern'], ['America/Chicago', 'USA — Central'],
  ['America/Denver', 'USA — Mountain'], ['America/Los_Angeles', 'USA — Pacific'], ['Europe/London', 'United Kingdom'], ['Europe/Dublin', 'Ireland'], ['Europe/Rome', 'Italy'],
  ['Europe/Berlin', 'Germany'], ['Pacific/Auckland', 'New Zealand'], ['Asia/Dubai', 'UAE'], ['Asia/Singapore', 'Singapore'], ['Asia/Hong_Kong', 'Hong Kong'],
];
export const zoneName = (z: string) => ZONES.find(([v]) => v === z)?.[1] ?? z;
/** A first guess from the country code, which the office can change. */
const BY_CODE: [string, string][] = [['+91', 'Asia/Kolkata'], ['+61', 'Australia/Melbourne'], ['+64', 'Pacific/Auckland'], ['+44', 'Europe/London'], ['+353', 'Europe/Dublin'], ['+39', 'Europe/Rome'], ['+49', 'Europe/Berlin'], ['+971', 'Asia/Dubai'], ['+65', 'Asia/Singapore'], ['+852', 'Asia/Hong_Kong'], ['+1', 'America/Toronto']];
export const guessZone = (phone: string) => BY_CODE.find(([c]) => phone.replace(/[^\d+]/g, '').startsWith(c))?.[1];
/** Spaces, brackets and dashes are fine to type; a full number pasted after a prefilled code replaces it. */
export const cleanPhone = (v: string) => { const d = v.slice(v.lastIndexOf('+') + 1).replace(/\D/g, ''); return d ? `+${d}` : ''; };
export const CURRENCIES: [string, string][] = ['INR', 'AUD', 'CAD', 'USD', 'GBP', 'NZD', 'EUR'].map((c) => [c, c]);
