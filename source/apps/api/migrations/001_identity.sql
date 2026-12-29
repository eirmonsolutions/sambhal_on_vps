-- 001  Identity, care circles, sessions and plumbing.
-- Forward-only. Never edit a migration that has run anywhere; add a new one.

create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- ---------------------------------------------------------------- people --

create table users (
  id            uuid primary key default gen_random_uuid(),
  phone_e164    text not null unique,
  full_name     text not null,
  email         text,
  locale        text not null default 'en' check (locale in ('en','hi','pa')),
  timezone      text not null default 'Asia/Kolkata',
  is_staff      boolean not null default false,
  disabled_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger users_updated before update on users
  for each row execute function set_updated_at();

-- A care circle is the unit of the system: one elderly parent, the family who
-- subscribe for them, and the coordinator assigned to them.
create table care_circles (
  id            uuid primary key default gen_random_uuid(),
  elder_name    text not null,
  elder_dob     date,
  city          text not null,
  address       text,
  timezone      text not null default 'Asia/Kolkata',
  status        text not null default 'active' check (status in ('active','paused','ended')),
  onboarding_step smallint not null default 4 check (onboarding_step between 1 and 4),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger care_circles_updated before update on care_circles
  for each row execute function set_updated_at();

create table circle_members (
  circle_id     uuid not null references care_circles(id) on delete cascade,
  user_id       uuid not null references users(id) on delete cascade,
  role          text not null check (role in ('owner','member','elder','coordinator','desk')),
  relationship  text,
  invited_by    uuid references users(id),
  joined_at     timestamptz not null default now(),
  revoked_at    timestamptz,
  primary key (circle_id, user_id)
);
create index circle_members_user on circle_members (user_id) where revoked_at is null;

-- Exactly one elder per circle, and one owner. Enforced, not merely intended.
create unique index circle_one_elder on circle_members (circle_id)
  where role = 'elder' and revoked_at is null;
create unique index circle_one_owner on circle_members (circle_id)
  where role = 'owner' and revoked_at is null;

-- Coordinator changes are recorded, never overwritten: the family can always see
-- who was responsible for an entry at the time it was written.
create table coordinator_assignments (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  user_id       uuid not null references users(id),
  started_at    timestamptz not null default now(),
  ended_at      timestamptz
);
create unique index coordinator_one_active on coordinator_assignments (circle_id)
  where ended_at is null;

create table invites (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  phone_e164    text not null,
  full_name     text not null,
  relationship  text,
  role          text not null check (role in ('member','elder')),
  invited_by    uuid not null references users(id),
  accepted_at   timestamptz,
  revoked_at    timestamptz,
  created_at    timestamptz not null default now()
);
create index invites_phone on invites (phone_e164) where accepted_at is null and revoked_at is null;

-- ------------------------------------------------------------- sessions --

create table otp_codes (
  id            uuid primary key default gen_random_uuid(),
  phone_e164    text not null,
  code_hash     text not null,
  expires_at    timestamptz not null,
  attempts      smallint not null default 0,
  consumed_at   timestamptz,
  locked_until  timestamptz,
  created_at    timestamptz not null default now()
);
create index otp_codes_phone on otp_codes (phone_e164, created_at desc);

create table refresh_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users(id) on delete cascade,
  token_hash    text not null unique,
  device_id     text not null,
  platform      text not null check (platform in ('ios','android','web')),
  device_name   text,
  expires_at    timestamptz not null,
  rotated_to    uuid references refresh_tokens(id),
  revoked_at    timestamptz,
  last_used_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index refresh_tokens_user on refresh_tokens (user_id) where revoked_at is null;

create table push_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users(id) on delete cascade,
  token         text not null unique,
  platform      text not null check (platform in ('ios','android','web')),
  device_id     text,
  last_seen_at  timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

create table notification_prefs (
  user_id       uuid primary key references users(id) on delete cascade,
  prefs         jsonb not null default '{}'::jsonb,
  updated_at    timestamptz not null default now()
);

-- ------------------------------------------------------------- plumbing --

create table audit_log (
  id            bigserial primary key,
  at            timestamptz not null default now(),
  actor_id      uuid,
  circle_id     uuid,
  action        text not null,
  entity        text,
  entity_id     uuid,
  diff          jsonb
);
create index audit_log_circle on audit_log (circle_id, at desc);

-- Offline writes replay with a client-generated key, so a retry cannot double-submit.
create table idempotency_keys (
  key           text primary key,
  user_id       uuid not null references users(id) on delete cascade,
  route         text not null,
  response      jsonb not null,
  status_code   smallint not null,
  created_at    timestamptz not null default now()
);

create table job_runs (
  id            uuid primary key default gen_random_uuid(),
  job           text not null,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  ok            boolean,
  detail        jsonb
);
create index job_runs_job on job_runs (job, started_at desc);
