-- Phase 4: Review screen. A small history log of what happens to tasks. Safe to run once.
-- No existing tasks, folders or people are changed.

-- 1. backup
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;
create table if not exists backup.tasks_before_phase4 as table public.tasks;

-- 2. event log
create table if not exists public.task_events (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  task_id       uuid references public.tasks(id) on delete set null,
  kind          text not null check (kind in ('created', 'completed', 'rescheduled', 'inbox_received', 'inbox_accepted', 'sent_back')),
  at            timestamptz not null default now(),
  -- what the task looked like at that moment (so filters work even after it changes)
  project_id    uuid,
  assignee_id   uuid,
  goal_id       uuid,
  task_title    text
);
create index if not exists task_events_ws_at_idx on public.task_events (workspace_id, at);
create index if not exists task_events_task_idx on public.task_events (task_id);

alter table public.task_events enable row level security;
drop policy if exists "members read task_events" on public.task_events;
create policy "members read task_events" on public.task_events
  for select using (is_member(workspace_id));
-- rows are written only by the trigger below

-- 3. record events automatically
create or replace function public.log_task_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  kinds text[] := '{}';
  k text;
begin
  if tg_op = 'INSERT' then
    kinds := array['created'];
    if new.in_inbox then kinds := kinds || 'inbox_received'; end if;
    if new.status = 'done' then kinds := kinds || 'completed'; end if;
  else
    if new.status = 'done' and old.status <> 'done' then kinds := kinds || 'completed'; end if;
    if new.status <> 'done' and not new.in_inbox and not old.in_inbox
       and (new.work_window is distinct from old.work_window
            or new.window_set_on is distinct from old.window_set_on
            or new.due_date is distinct from old.due_date) then
      kinds := kinds || 'rescheduled';
    end if;
    if old.in_inbox and not new.in_inbox then
      kinds := kinds || (case when new.sent_back_at is not null then 'sent_back' else 'inbox_accepted' end);
    end if;
    if new.in_inbox and not old.in_inbox and old.sent_back_at is not null then
      kinds := kinds || 'inbox_received';
    end if;
  end if;

  foreach k in array kinds loop
    insert into task_events (workspace_id, task_id, kind, project_id, assignee_id, goal_id, task_title)
    values (new.workspace_id, new.id, k, new.project_id, new.assignee_id, new.goal_id, new.title);
  end loop;
  return null;
end;
$$;

drop trigger if exists log_task_event on public.tasks;
create trigger log_task_event after insert or update on public.tasks
  for each row execute function public.log_task_event();

-- 4. fill in history we already know (only if the log is still empty)
insert into public.task_events (workspace_id, task_id, kind, at, project_id, assignee_id, goal_id, task_title)
select t.workspace_id, t.id, x.kind, x.at, t.project_id, t.assignee_id, t.goal_id, t.title
from public.tasks t
cross join lateral (
  values ('created', t.created_at),
         ('completed', t.completed_at),
         ('inbox_received', case when t.inbox_from is not null then t.created_at end)
) as x(kind, at)
where x.at is not null
  and (x.kind <> 'completed' or t.status = 'done')
  and not exists (select 1 from public.task_events);
