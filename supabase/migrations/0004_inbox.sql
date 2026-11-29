-- Phase 2: Inbox.
-- Tasks created by someone other than Neta (Claude via the connector, or later a team member)
-- land in the Inbox first. Neta can Accept, Send back (with a note) or Delete them.
-- Safe to run once. Existing tasks are untouched (all new columns start empty / false).

-- ───────── 1. backup ─────────
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;
create table if not exists backup.tasks_before_phase2 as table public.tasks;

-- ───────── 2. new columns ─────────
alter table public.tasks
  add column if not exists in_inbox       boolean not null default false,
  add column if not exists inbox_from     text,        -- e.g. 'Claude' or a team member's name
  add column if not exists sent_back_note text,
  add column if not exists sent_back_at   timestamptz;

create index if not exists tasks_inbox_idx on public.tasks (workspace_id) where in_inbox;

-- ───────── 3. team members' tasks go to the Inbox (applies once Phase 5 adds logins) ─────────
create or replace function public.route_to_inbox()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.created_by is not null and exists (
    select 1 from workspace_members m
    where m.workspace_id = new.workspace_id and m.user_id = new.created_by and m.role <> 'owner'
  ) then
    new.in_inbox := true;
    if new.inbox_from is null then
      select coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), u.email) into new.inbox_from
      from auth.users u where u.id = new.created_by;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists route_to_inbox on public.tasks;
create trigger route_to_inbox before insert on public.tasks
  for each row execute function public.route_to_inbox();

-- ───────── 4. connector: add_task can go to the Inbox (default) or straight to the list ─────────
create or replace function public.api_add_task(p_key text, p_task jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ws uuid := _api_workspace(p_key);
  v_project uuid := (p_task->>'project_id')::uuid;
  v_assignee uuid := nullif(p_task->>'assignee_id', '')::uuid;
  v_inbox boolean := coalesce((p_task->>'to_inbox')::boolean, true);
  result jsonb;
begin
  if v_project is null then raise exception 'project_id is required'; end if;
  if v_assignee is null then
    select id into v_assignee from people where workspace_id = ws and type = 'me';
  end if;
  perform _api_check_ids(ws, v_project, v_assignee, null);

  insert into tasks (workspace_id, project_id, assignee_id, title, work_window, window_set_on, due_date, brief, status, created_by, in_inbox, inbox_from)
  values (
    ws, v_project, v_assignee,
    trim(p_task->>'title'),
    coalesce(nullif(p_task->>'work_window', ''), 'this_week'),
    coalesce(nullif(p_task->>'window_set_on', '')::date, current_date),
    nullif(p_task->>'due_date', '')::date,
    nullif(p_task->>'brief', ''),
    coalesce(nullif(p_task->>'status', ''), 'not_started'),
    null,
    v_inbox,
    case when v_inbox then coalesce(nullif(p_task->>'inbox_from', ''), 'Claude') end
  )
  returning to_jsonb(tasks.*) into result;
  return result;
end;
$$;

-- ───────── 5. connector: when Claude revises a sent-back task, it returns to the Inbox ─────────
create or replace function public.api_update_task(p_key text, p_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ws uuid := _api_workspace(p_key);
  result jsonb;
begin
  if not exists (select 1 from tasks where id = p_id and workspace_id = ws) then raise exception 'unknown task'; end if;
  perform _api_check_ids(ws,
    nullif(p_patch->>'project_id', '')::uuid,
    nullif(p_patch->>'assignee_id', '')::uuid,
    nullif(p_patch->>'waiting_on_id', '')::uuid);

  update tasks set
    title          = case when p_patch ? 'title' then trim(p_patch->>'title') else title end,
    status         = case when p_patch ? 'status' then p_patch->>'status' else status end,
    work_window    = case when p_patch ? 'work_window' then p_patch->>'work_window' else work_window end,
    window_set_on  = case when p_patch ? 'window_set_on' then (p_patch->>'window_set_on')::date else window_set_on end,
    due_date       = case when p_patch ? 'due_date' then nullif(p_patch->>'due_date', '')::date else due_date end,
    follow_up_date = case when p_patch ? 'follow_up_date' then nullif(p_patch->>'follow_up_date', '')::date else follow_up_date end,
    project_id     = case when p_patch ? 'project_id' then (p_patch->>'project_id')::uuid else project_id end,
    assignee_id    = case when p_patch ? 'assignee_id' then nullif(p_patch->>'assignee_id', '')::uuid else assignee_id end,
    waiting_on_id  = case when p_patch ? 'waiting_on_id' then nullif(p_patch->>'waiting_on_id', '')::uuid else waiting_on_id end,
    brief          = case when p_patch ? 'brief' then nullif(p_patch->>'brief', '') else brief end,
    completed_at   = case when p_patch->>'status' = 'done' then now() when p_patch ? 'status' then null else completed_at end,
    in_inbox       = case when sent_back_at is not null then true else in_inbox end,
    sent_back_at   = null
  where id = p_id and workspace_id = ws
  returning to_jsonb(tasks.*) into result;
  return result;
end;
$$;
