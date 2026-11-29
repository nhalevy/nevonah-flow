-- Phase 3: Time tracking + timesheet. Safe to run once.
-- Existing tasks, folders and people are not changed, except switching on "billable by default"
-- for Chabad TMR folders and Nevonah's Clients folder (+ the client folders inside it).

-- 1. backup
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;
create table if not exists backup.projects_before_phase3 as table public.projects;
create table if not exists backup.tasks_before_phase3 as table public.tasks;

-- 2. billable settings
alter table public.projects add column if not exists billable_default boolean not null default false;
alter table public.tasks add column if not exists billable boolean; -- null = follow the folder

update public.projects p set billable_default = true
from public.domains d
where d.id = p.domain_id
  and (
    d.slug = 'tmr'
    or (d.slug = 'nevonah' and (p.is_client_hub or p.parent_id in (select id from public.projects where is_client_hub)))
  );

-- 3. time entries
create table if not exists public.time_entries (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  task_id       uuid references public.tasks(id) on delete set null,     -- hours survive a deleted task
  project_id    uuid references public.projects(id) on delete set null,
  task_title    text not null,                                           -- snapshot for the timesheet
  person_id     uuid references public.people(id) on delete set null,
  entry_date    date not null default current_date,
  started_at    timestamptz,
  ended_at      timestamptz,
  minutes       integer not null default 0 check (minutes >= 0),
  running       boolean not null default false,
  billable      boolean not null default false,
  note          text,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (not running or started_at is not null)
);
create index if not exists time_entries_ws_date_idx on public.time_entries (workspace_id, entry_date);
create index if not exists time_entries_task_idx on public.time_entries (task_id);
-- only one running timer per person
create unique index if not exists time_entries_one_running on public.time_entries (person_id) where running;

alter table public.time_entries enable row level security;
drop policy if exists "members manage time_entries" on public.time_entries;
create policy "members manage time_entries" on public.time_entries
  for all using (is_member(workspace_id)) with check (is_member(workspace_id));

-- keep updated_at fresh
create or replace function public.touch_time_entry()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists touch_time_entry on public.time_entries;
create trigger touch_time_entry before update on public.time_entries
  for each row execute function public.touch_time_entry();

-- 4. new client folders copy the Clients folder's billable setting
create or replace function public.inherit_billable()
returns trigger language plpgsql as $$
begin
  if new.parent_id is not null then
    select billable_default into new.billable_default from public.projects where id = new.parent_id;
  end if;
  return new;
end;
$$;
drop trigger if exists inherit_billable on public.projects;
create trigger inherit_billable before insert on public.projects
  for each row execute function public.inherit_billable();
