-- 002  The activity feed, media and the coordinator thread.

create table media (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  kind          text not null check (kind in ('photo','video','document')),
  storage_key   text not null,
  mime_type     text not null,
  bytes         integer not null,
  caption       text,
  uploaded      boolean not null default false,
  created_by    uuid not null references users(id),
  created_at    timestamptz not null default now()
);
create index media_circle on media (circle_id, created_at desc);

-- Updates are a feed, not a join over everything else. A visit writes its own row
-- AND an update row: the feed stays fast, and correcting a visit never silently
-- rewrites what the family already read.
create table updates (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  kind          text not null check (kind in
                  ('visit','call','doctor','task','money','safety','photo','festival','video_call')),
  title         text not null,
  body          text,
  occurred_at   timestamptz not null default now(),
  entity        text,                       -- 'appointment' | 'task' | 'incident' | ...
  entity_id     uuid,
  corrects      uuid references updates(id),
  superseded_by uuid references updates(id),
  created_by    uuid not null references users(id),
  created_at    timestamptz not null default now()
);
create index updates_feed on updates (circle_id, occurred_at desc, id desc);
create index updates_kind on updates (circle_id, kind, occurred_at desc);

create table update_media (
  update_id     uuid not null references updates(id) on delete cascade,
  media_id      uuid not null references media(id) on delete cascade,
  position      smallint not null default 0,
  primary key (update_id, media_id)
);

create table messages (
  id            uuid primary key default gen_random_uuid(),
  circle_id     uuid not null references care_circles(id) on delete cascade,
  sender_id     uuid not null references users(id),
  body          text,
  media_id      uuid references media(id),
  sent_at       timestamptz not null default now(),
  read_by       jsonb not null default '{}'::jsonb
);
create index messages_thread on messages (circle_id, sent_at desc);
