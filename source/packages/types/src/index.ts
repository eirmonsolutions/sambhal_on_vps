/**
 * Shared contract between the API and both apps.
 *
 * Every request body the API accepts is validated against a schema in here, and the
 * apps build their forms from the same schemas. If a field changes shape, both sides
 * break at compile time rather than at 2am in Ludhiana.
 */
import { z } from 'zod';

/* ------------------------------------------------------------------ enums */

export const Role = z.enum(['owner', 'member', 'elder', 'coordinator', 'desk']);
export type Role = z.infer<typeof Role>;

/** Roles that belong to the family app. */
export const FAMILY_ROLES: Role[] = ['owner', 'member'];
/** Roles that belong to the coordinator app / desk console. */
export const STAFF_ROLES: Role[] = ['coordinator', 'desk'];

export const Locale = z.enum(['en', 'hi', 'pa']);
export type Locale = z.infer<typeof Locale>;

export const UpdateKind = z.enum([
  'visit', 'call', 'doctor', 'task', 'money', 'safety', 'photo', 'festival', 'video_call',
]);
export type UpdateKind = z.infer<typeof UpdateKind>;

export const ServiceArea = z.enum([
  'finance', 'mobility', 'emergency', 'companionship', 'safety', 'addon',
]);
export type ServiceArea = z.infer<typeof ServiceArea>;

export const TaskStatus = z.enum([
  'open', 'scheduled', 'in_progress', 'needs_family', 'done', 'cancelled',
]);
export type TaskStatus = z.infer<typeof TaskStatus>;

export const AppointmentKind = z.enum(['doctor', 'checkup', 'physio', 'vaccination', 'lab']);
export type AppointmentKind = z.infer<typeof AppointmentKind>;
export const AppointmentStatus = z.enum(['scheduled', 'done', 'missed', 'cancelled']);
export type AppointmentStatus = z.infer<typeof AppointmentStatus>;

export const IncidentStatus = z.enum(['open', 'on_site', 'hospital', 'resolved']);
export type IncidentStatus = z.infer<typeof IncidentStatus>;

export const IncidentSource = z.enum(['elder_app', 'family_app', 'desk', 'device']);
export type IncidentSource = z.infer<typeof IncidentSource>;

export const IncidentEventName = z.enum([
  'opened', 'acknowledged', 'called', 'dispatched', 'reached',
  'admitted', 'family_notified', 'escalated', 'resolved', 'cancelled',
]);

export const RequestCategory = z.enum([
  'doctor', 'paperwork', 'repair', 'companion', 'errand', 'addon',
]);
export type RequestCategory = z.infer<typeof RequestCategory>;
export const RequestStatus = z.enum([
  'received', 'assigned', 'in_progress', 'needs_family', 'done', 'cancelled',
]);
export type RequestStatus = z.infer<typeof RequestStatus>;
export const Urgency = z.enum(['normal', 'soon', 'urgent']);
export type Urgency = z.infer<typeof Urgency>;

export const PlanCode = z.enum(['connect', 'care_plus', 'total', 'nri_premium']);
export type PlanCode = z.infer<typeof PlanCode>;

export const MediaKind = z.enum(['photo', 'video', 'document']);
export type MediaKind = z.infer<typeof MediaKind>;
export const DeviceKind = z.enum(['pendant', 'pull_cord', 'camera', 'sensor']);
export const DeviceStatus = z.enum(['ok', 'attention', 'offline']);

export const NotificationCategory = z.enum([
  'emergency', 'visits', 'health', 'money', 'photos', 'reports', 'approvals',
]);
export type NotificationCategory = z.infer<typeof NotificationCategory>;

/* --------------------------------------------------------------- requests */

const phone = z.string().regex(/^\+[1-9]\d{7,14}$/, 'Enter the full number with its country code, like +91 98765 43210.');

export const RequestCodeBody = z.object({ phone_e164: phone });

export const VerifyCodeBody = z.object({
  phone_e164: phone,
  code: z.string().regex(/^\d{6}$/),
  device: z.object({
    id: z.string().min(8).max(128),
    platform: z.enum(['ios', 'android', 'web']),
    name: z.string().max(80).optional(),
  }),
});

export const RefreshBody = z.object({ refresh_token: z.string().min(20) });

export const CreateUpdateBody = z.object({
  kind: UpdateKind,
  title: z.string().min(2).max(160),
  body: z.string().max(4000).optional(),
  occurred_at: z.coerce.date().optional(),
  media_ids: z.array(z.string().uuid()).max(12).optional(),
  /** Set when this corrects an earlier entry — the original is kept and marked. */
  corrects_update_id: z.string().uuid().optional(),
});

export const CreateVitalsBody = z.object({
  measured_at: z.coerce.date().optional(),
  systolic: z.number().int().min(50).max(300).optional(),
  diastolic: z.number().int().min(30).max(200).optional(),
  pulse: z.number().int().min(20).max(220).optional(),
  weight_kg: z.number().min(10).max(250).optional(),
  fasting_sugar: z.number().int().min(30).max(600).optional(),
  note: z.string().max(1000).optional(),
});

export const LogDoseBody = z.object({
  due_at: z.coerce.date(),
  taken: z.boolean(),
  taken_at: z.coerce.date().optional(),
});

export const UpdateTaskBody = z.object({
  status: TaskStatus.optional(),
  due_on: z.coerce.date().nullable().optional(),
  detail: z.string().max(2000).optional(),
  receipt_media_id: z.string().uuid().nullable().optional(),
  note: z.string().max(500).optional(),
});

export const CreateTaskBody = z.object({
  area: ServiceArea,
  kind: z.string().min(2).max(40),
  title: z.string().min(3).max(160),
  detail: z.string().max(2000).optional(),
  due_on: z.coerce.date().optional(),
});

export const CreateAppointmentBody = z.object({
  kind: AppointmentKind,
  title: z.string().min(3).max(160),
  clinician: z.string().max(120).optional(),
  facility: z.string().max(160).optional(),
  scheduled_for: z.coerce.date(),
  transport: z.string().max(120).optional(),
});

export const CompleteAppointmentBody = z.object({
  summary: z.string().trim().min(5, 'A visit summary is what the family actually reads. Write a line.').max(4000),
  document_id: z.string().uuid().nullable().optional(),
});

export const CreateRequestBody = z.object({
  category: RequestCategory,
  body: z.string().min(3).max(2000),
  urgency: Urgency.default('normal'),
  wanted_by: z.coerce.date().optional(),
  media_ids: z.array(z.string().uuid()).max(5).optional(),
});

export const UpdateRequestBody = z.object({
  status: RequestStatus,
  note: z.string().max(1000).optional(),
  assigned_to: z.string().uuid().nullable().optional(),
});

export const CreateMessageBody = z.object({
  body: z.string().max(4000).optional(),
  media_id: z.string().uuid().optional(),
}).refine((v) => Boolean(v.body?.trim() || v.media_id), {
  message: 'a message needs text or an attachment',
});

export const OpenIncidentBody = z.object({
  source: IncidentSource,
  note: z.string().max(1000).optional(),
});

export const IncidentEventBody = z.object({
  event: IncidentEventName,
  detail: z.string().max(1000).optional(),
});

export const BookCallBody = z.object({ slot_start: z.coerce.date() });

export const InviteBody = z.object({
  phone_e164: phone,
  full_name: z.string().min(2).max(120),
  relationship: z.string().max(40).optional(),
  role: z.enum(['member', 'elder']).default('member'),
});

export const NotificationPrefsBody = z.object({
  prefs: z.record(NotificationCategory, z.boolean()),
});

export const PresignUploadBody = z.object({
  kind: MediaKind,
  mime_type: z.string().min(3).max(120),
  bytes: z.number().int().positive().max(100 * 1024 * 1024),
  filename: z.string().max(200).optional(),
});

export const PublishReportBody = z.object({
  narrative: z.string().min(20).max(8000),
  recommendations: z.array(z.string().max(400)).max(10),
});

/* ------------------------------------------------------- response shapes */

export const ErrorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});
export type ErrorBody = z.infer<typeof ErrorBody>;

export const ERROR_CODES = [
  'invalid', 'unauthenticated', 'token_expired', 'not_a_member', 'role_forbidden',
  'not_found', 'already_open', 'conflict', 'rate_limited', 'unavailable', 'internal',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/* ----------------------------------------------------------------- admin */

const timezone = z.string().max(60).refine((v) => {
  try { new Intl.DateTimeFormat('en', { timeZone: v }); return true; } catch { return false; }
}, 'Choose a timezone from the list.');
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a full date.')
  .refine((v) => new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v) ?? false, 'That date does not exist.');
const personName = z.string().trim().min(2, 'Enter their full name.').max(120);

export const CircleStatus = z.enum(['active', 'paused', 'ended']);

export const CreateFamilyBody = z.object({
  elder: z.object({
    full_name: personName,
    dob: calendarDate.nullable().optional(),
    city: z.string().trim().min(2, 'Enter the city.').max(80),
    address: z.string().trim().max(400).nullable().optional(),
    /** Only when the elder will use the app themselves. */
    phone_e164: phone.nullable().optional(),
    locale: Locale.default('pa'),
  }),
  owner: z.object({
    full_name: personName,
    phone_e164: phone,
    relationship: z.string().trim().max(40).nullable().optional(),
    timezone: timezone.default('Asia/Kolkata'),
  }),
  coordinator_id: z.string().uuid().nullable().optional(),
  plan_code: PlanCode.nullable().optional(),
  billing_ccy: z.string().regex(/^[A-Z]{3}$/).default('INR'),
});

export const UpdateFamilyBody = z.object({
  elder_name: personName.optional(),
  elder_dob: calendarDate.nullable().optional(),
  city: z.string().trim().min(2).max(80).optional(),
  address: z.string().trim().max(400).nullable().optional(),
  status: CircleStatus.optional(),
  plan_code: PlanCode.nullable().optional(),
  billing_ccy: z.string().regex(/^[A-Z]{3}$/).optional(),
});

export const AddFamilyMemberBody = z.object({
  full_name: personName,
  phone_e164: phone,
  role: z.enum(['member', 'elder']).default('member'),
  relationship: z.string().trim().max(40).nullable().optional(),
  timezone: timezone.default('Asia/Kolkata'),
  locale: Locale.default('en'),
});

export const SignInCodeBody = z.object({ phone_e164: phone });

export const AssignCoordinatorBody = z.object({ user_id: z.string().uuid().nullable() });

export const CreateStaffBody = z.object({
  full_name: personName,
  phone_e164: phone,
  is_desk: z.boolean().default(false),
  is_admin: z.boolean().default(false),
});

export const UpdateStaffBody = z.object({
  full_name: personName.optional(),
  is_desk: z.boolean().optional(),
  is_admin: z.boolean().optional(),
  disabled: z.boolean().optional(),
});
