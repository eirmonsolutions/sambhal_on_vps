-- 005  Admins, and desk staff who no longer need a membership in some family to count as the desk.

alter table users add column is_admin boolean not null default false;
alter table users add column is_desk  boolean not null default false;
alter table users add constraint users_admin_is_staff check (not (is_admin or is_desk) or is_staff);

update users u set is_desk = true
 where u.is_staff and exists (
   select 1 from circle_members m where m.user_id = u.id and m.role = 'desk' and m.revoked_at is null);

create index audit_log_recent on audit_log (id desc);
