/** Response shapes the screens read. Request bodies are typed in @sambhal/types. */
import type {
  IncidentStatus, RequestCategory, RequestStatus, ServiceArea, TaskStatus, UpdateKind, Urgency,
} from '@sambhal/types';

export type Update = {
  id: string; kind: UpdateKind; title: string; body: string | null; occurred_at: string; author: string;
  media?: { id: string; kind: string; url: string; caption: string | null }[];
};
export type Page<T> = { items: T[]; next_cursor: string | null };
export type Dose = { due_at: string; label: string | null; logged: boolean; taken: boolean };
export type Medicine = { id: string; name: string; dose: string; doses: Dose[] };
export type Appointment = {
  id: string; kind: string; title: string; clinician: string | null; facility: string | null;
  scheduled_for: string; escort: string | null; transport: string | null;
};
export type Vitals = {
  measured_at: string; systolic: number | null; diastolic: number | null; pulse: number | null;
  weight_kg: number | null; fasting_sugar: number | null; note: string | null;
};
export type Health = {
  upcoming: Appointment[]; awaiting_summary: Appointment[]; medicines_today: Medicine[]; vitals: Vitals | null;
  last_visit: { id: string; title: string; at: string; summary: string | null } | null;
};
export type Task = {
  id: string; area: ServiceArea; kind: string; title: string; detail: string | null;
  due_on: string | null; status: TaskStatus; amount_inr?: number | null;
};
export type CareRequest = {
  id: string; category: RequestCategory; body: string; urgency: Urgency; status: RequestStatus;
  raised_by: string | null; latest_note: string | null; created_at: string; tracker: { step: string; reached: boolean }[];
};
export type LiveRef = { id: string; status: IncidentStatus; opened_at: string } | null;
export type IncidentDetail = {
  incident: {
    id: string; status: IncidentStatus | 'cancelled'; source: string; opened_at: string;
    acknowledged_at: string | null; outcome: string | null; closed_at: string | null;
  };
  timeline: { id: string; at: string; actor: string; event: string; detail: string | null }[];
  tieups: { id: string; name: string; speciality: string | null; eta_minutes: number | null; phone: string | null }[];
  contacts: { id: string; name: string; role: string; phone: string }[];
};
