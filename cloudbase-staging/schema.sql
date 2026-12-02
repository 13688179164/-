-- GOODWORK staging schema (CloudBase PostgreSQL)
create table if not exists goodwork_users (
  username      text primary key,
  auth_uid      text unique not null,
  name          text not null,
  role          text not null default 'member' check (role in ('admin','member')),
  status        text not null default 'active' check (status in ('active','disabled')),
  created_at    timestamptz not null default now(),
  last_login_at timestamptz
);

alter table goodwork_tasks add column if not exists applicant_uid text;
alter table goodwork_tasks add column if not exists reviewed_by text;
alter table goodwork_tasks add column if not exists reviewed_at timestamptz;
alter table goodwork_tasks add column if not exists review_note text;
alter table goodwork_tasks add column if not exists version integer not null default 1;
alter table goodwork_tasks add column if not exists legacy_unclaimed boolean not null default false;

-- 附件金额核对（风险识别）
alter table goodwork_tasks add column if not exists risk_flag boolean not null default false;
alter table goodwork_tasks add column if not exists risk_level text;
alter table goodwork_tasks add column if not exists risk_amount numeric(12,2);
alter table goodwork_tasks add column if not exists risk_reason text;
alter table goodwork_tasks add column if not exists risk_source text;
alter table goodwork_tasks add column if not exists risk_review text;
alter table goodwork_tasks add column if not exists risk_checked_at timestamptz;

create table if not exists goodwork_attachment_ocr (
  id                text primary key,
  task_id           text not null,
  attachment_id     text,
  attachment_name   text,
  recognized_amount numeric(12,2),
  status            text not null default 'unrecognized',
  reason            text,
  confidence        numeric(5,2),
  raw_text          text,
  created_at        timestamptz not null default now()
);

alter table goodwork_attachments add column if not exists uploader_uid text;
alter table goodwork_attachments add column if not exists storage_path text;

create table if not exists goodwork_audit (
  id          bigserial primary key,
  actor_uid   text not null,
  actor_name  text,
  action      text not null,
  target_type text not null,
  target_id   text,
  from_status text,
  to_status   text,
  detail      jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists idx_tasks_applicant on goodwork_tasks(applicant_uid);
create index if not exists idx_tasks_status    on goodwork_tasks(status);
create index if not exists idx_audit_target    on goodwork_audit(target_type, target_id);
create index if not exists idx_ocr_task        on goodwork_attachment_ocr(task_id);

insert into goodwork_users(username, auth_uid, name, role, status)
values ('1258046614', '1258046614', '李嘉航', 'admin', 'active')
on conflict (username) do update
  set auth_uid = excluded.auth_uid, name = excluded.name, role = excluded.role, status = excluded.status;
