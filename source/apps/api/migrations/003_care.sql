-- 003  The five service areas: health, money, mobility, safety, companionship.

create table appointments (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  kind          text not null check (kind in ('doctor','checkup','physio','vaccination','lab')),
  title         text not null,
  clinician     text,
  facility      text,
  scheduled_for timestamptz not null,
  escort_user   uuid references users(id),
  transport     text,
  status        text not null default 'scheduled'
                  check (status in ('scheduled','done','missed','cancelled')),
  summary       text,
  document_id   uuid references media(id),
  created_by    uuid not null references users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger appointments_updated before update on appointments
  for each row execute function set_updated_at();
create index appointments_circle on appointments (circle_id, scheduled_for);

create table medications (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  name          text not null,
  dose          text not null,
  -- [{"time":"08:00","label":"Morning"}, …] in the circle's timezone
  schedule      jsonb not null default '[]'::jsonb,
  started_on    date not null default current_date,
  ended_on      date,
  created_at    timestamptz not null default now()
);
create index medications_circle on medications (circle_id) where ended_on is null;

create table medication_logs (
  id            uuid primary key default gen_random_uuid(),
  medication_id uuid not null references medications(id) on delete cascade,
  due_at        timestamptz not null,
  taken_at      timestamptz,
  source        text not null default 'coordinator'
                  check (source in ('coordinator','elder','family')),
  created_at    timestamptz not null default now(),
  unique (medication_id, due_at)
);
create index medication_logs_due on medication_logs (medication_id, due_at desc);

create table vitals (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  measured_at   timestamptz not null default now(),
  systolic      smallint,
  diastolic     smallint,
  pulse         smallint,
  weight_kg     numeric(5,2),
  fasting_sugar smallint,
  note          text,
  created_by    uuid not null references users(id),
  created_at    timestamptz not null default now()
);
create index vitals_circle on vitals (circle_id, measured_at desc);

-- One table across all five service areas. A bill, an FD renewal and a loose stair
-- railing are the same shape: something owed, a due date, a status, a receipt.
create table tasks (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  area          text not null check (area in
                  ('finance','mobility','emergency','companionship','safety','addon')),
  kind          text not null,
  title         text not null,
  detail        text,
  due_on        date,
  status        text not null default 'open' check (status in
                  ('open','scheduled','in_progress','needs_family','done','cancelled')),
  amount_inr    numeric(12,2),
  recurrence    text,                      -- 'monthly' | 'yearly' | null
  completed_at  timestamptz,
  receipt_id    uuid references media(id),
  assigned_to   uuid references users(id),
  created_by    uuid references users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger tasks_updated before update on tasks
  for each row execute function set_updated_at();
create index tasks_board on tasks (circle_id, status, due_on);
create index tasks_area on tasks (circle_id, area, status);

create table safety_audits (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  scored_on     date not null,
  score         smallint not null check (score between 0 and 10),
  -- [{"item":"grab bars — bathroom","done":true,"note":"installed 12 Jun"}, …]
  findings      jsonb not null default '[]'::jsonb,
  next_due_on   date,
  created_by    uuid not null references users(id),
  created_at    timestamptz not null default now()
);
create index safety_audits_circle on safety_audits (circle_id, scored_on desc);

create table devices (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  kind          text not null check (kind in ('pendant','pull_cord','camera','sensor')),
  label         text not null,
  status        text not null default 'ok' check (status in ('ok','attention','offline')),
  battery_pct   smallint,
  last_tested_at timestamptz,
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger devices_updated before update on devices
  for each row execute function set_updated_at();

create table insurance_policies (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  insurer       text not null,
  product       text not null,
  policy_no     text,
  cashless      boolean not null default false,
  tpa_name      text,
  tpa_phone     text,
  premium_due_on date,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table hospital_tieups (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  name          text not null,
  speciality    text,
  distance_km   numeric(4,1),
  eta_minutes   smallint,
  phone         text,
  position      smallint not null default 0
);

create table emergency_contacts (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  name          text not null,
  role          text not null,
  phone         text not null,
  user_id       uuid references users(id),
  call_order    smallint not null default 0
);
create index emergency_contacts_circle on emergency_contacts (circle_id, call_order);

-- Scam calls stopped, suspicious visitors, anything the family should know about.
create table scam_reports (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  happened_on   date not null,
  channel       text not null,
  summary       text not null,
  action_taken  text,
  created_by    uuid not null references users(id),
  created_at    timestamptz not null default now()
);
