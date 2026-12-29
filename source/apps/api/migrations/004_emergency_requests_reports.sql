-- 004  Emergency, requests, plans and the monthly report.

create table incidents (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  opened_at     timestamptz not null default now(),
  opened_by     uuid not null references users(id),
  source        text not null check (source in ('elder_app','family_app','desk','device')),
  severity      text not null default 'high' check (severity in ('high','medium','low')),
  status        text not null default 'open'
                  check (status in ('open','on_site','hospital','resolved','cancelled')),
  acknowledged_at timestamptz,
  acknowledged_by uuid references users(id),
  outcome       text,
  closed_at     timestamptz,
  updated_at    timestamptz not null default now()
);
create trigger incidents_updated before update on incidents
  for each row execute function set_updated_at();
-- One open incident per circle. A second press during an emergency joins the first.
create unique index incidents_one_open on incidents (circle_id)
  where status in ('open','on_site','hospital');
create index incidents_circle on incidents (circle_id, opened_at desc);

create table incident_events (
  id            uuid primary key default gen_random_uuid(),
  incident_id   uuid not null references incidents(id) on delete cascade,
  at            timestamptz not null default now(),
  actor         text not null check (actor in ('desk','coordinator','family','elder','system')),
  actor_id      uuid references users(id),
  event         text not null check (event in
                  ('opened','acknowledged','called','dispatched','reached',
                   'admitted','family_notified','escalated','resolved','cancelled')),
  detail        text
);
create index incident_events_incident on incident_events (incident_id, at);

create table requests (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  raised_by     uuid not null references users(id),
  category      text not null check (category in
                  ('doctor','paperwork','repair','companion','errand','addon')),
  body          text not null,
  urgency       text not null default 'normal' check (urgency in ('normal','soon','urgent')),
  wanted_by     date,
  status        text not null default 'received' check (status in
                  ('received','assigned','in_progress','needs_family','done','cancelled')),
  assigned_to   uuid references users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger requests_updated before update on requests
  for each row execute function set_updated_at();
create index requests_circle on requests (circle_id, created_at desc);

create table request_events (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null references requests(id) on delete cascade,
  at            timestamptz not null default now(),
  status        text not null,
  note          text,
  actor_id      uuid references users(id)
);
create index request_events_request on request_events (request_id, at);

create table request_media (
  request_id    uuid not null references requests(id) on delete cascade,
  media_id      uuid not null references media(id) on delete cascade,
  primary key (request_id, media_id)
);

create table plans (
  code          text primary key check (code in ('connect','care_plus','total','nri_premium')),
  name          text not null,
  monthly_inr   integer,                   -- null means 'on request'
  position      smallint not null default 0,
  features      jsonb not null default '[]'::jsonb
);

create table subscriptions (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  plan_code     text not null references plans(code),
  billing_ccy   text not null default 'INR',
  started_on    date not null default current_date,
  ended_on      date,
  renews_on     date,
  created_at    timestamptz not null default now()
);
create unique index subscriptions_one_active on subscriptions (circle_id)
  where ended_on is null;

create table invoices (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  period_start  date not null,
  period_end    date not null,
  amount_inr    numeric(12,2) not null,
  amount_billed numeric(12,2),
  billed_ccy    text not null default 'INR',
  status        text not null default 'paid' check (status in ('due','paid','void')),
  issued_on     date not null default current_date,
  document_id   uuid references media(id)
);
create index invoices_circle on invoices (circle_id, issued_on desc);

create table reports (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  month         date not null,             -- first day of the month
  narrative     text not null default '',
  stats         jsonb not null default '{}'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,
  published_at  timestamptz,
  published_by  uuid references users(id),
  pdf_media_id  uuid references media(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (circle_id, month)
);
create trigger reports_updated before update on reports
  for each row execute function set_updated_at();

create table call_bookings (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  booked_by     uuid not null references users(id),
  slot_start    timestamptz not null,
  slot_end      timestamptz not null,
  room_url      text,
  status        text not null default 'booked'
                  check (status in ('booked','done','cancelled')),
  created_at    timestamptz not null default now()
);
create index call_bookings_circle on call_bookings (circle_id, slot_start);

-- Seed the four plans that sambhal.app advertises.
insert into plans (code, name, monthly_inr, position, features) values
  ('connect',     'Connect',     3500,  1, '["Shared coordinator","Weekly check-in call","24/7 emergency line","Monthly visit and report"]'),
  ('care_plus',   'Care+',       7000,  2, '["Dedicated coordinator","Fortnightly home visits","Full financial and admin support","Everything in Connect"]'),
  ('total',       'Total',      12000,  3, '["Weekly home visits","Full hospitalisation handling","Physiotherapy and nutrition included","Everything in Care+"]'),
  ('nri_premium', 'NRI Premium', null,  4, '["Time-zone-aligned reporting","Video-call updates on a fixed schedule","Billing in your home currency","Priority coordinator response"]')
on conflict (code) do nothing;
