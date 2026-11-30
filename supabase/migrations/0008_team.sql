-- Phase 5: team accounts and sharing. Safe to run once (re-running is harmless).
-- Nothing is deleted. For the owner, every access rule stays exactly as before.
-- Team members see only: folders shared with them, tasks assigned to them, tasks they created.
-- The Personal bucket can never be shared or assigned to a team member (enforced here, in the database).

-- ───────── 1. backup ─────────
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;
create table if not exists backup.tasks_before_phase5 as table public.tasks;
create table if not exists backup.projects_before_phase5 as table public.projects;
create table if not exists backup.people_before_phase5 as table public.people;
create table if not exists backup.time_entries_before_phase5 as table public.time_entries;
create table if not exists backup.workspace_members_before_phase5 as table public.workspace_members;

-- ───────── 2. invites + folder sharing ─────────
alter table public.people add column if not exists invited_at timestamptz;

create table if not exists public.folder_shares (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  person_id    uuid not null references public.people(id) on delete cascade,
  project_id   uuid not null references public.projects(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (person_id, project_id)
);
create index if not exists folder_shares_project_idx on public.folder_shares (project_id);
alter table public.folder_shares enable row level security;

-- ───────── 3. access helpers ─────────
create or replace function public.is_owner(ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members m
                 where m.workspace_id = ws and m.user_id = auth.uid() and m.role = 'owner');
$$;

create or replace function public.my_person(ws uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select id from people where workspace_id = ws and user_id = auth.uid() and auth.uid() is not null
  order by (type = 'me') desc limit 1;
$$;

create or replace function public.is_personal_project(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from projects p join domains d on d.id = p.domain_id
                 where p.id = pid and d.slug = 'personal');
$$;

-- shared with me directly, or through its parent folder
create or replace function public.shared_with_me(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from projects p
    join folder_shares s on s.project_id in (p.id, p.parent_id)
    join people pe on pe.id = s.person_id
    where p.id = pid and pe.user_id = auth.uid()
  );
$$;

create or replace function public.task_visible(ws uuid, pid uuid, assignee uuid, creator uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select is_owner(ws) or (
    is_member(ws) and not is_personal_project(pid)
    and (shared_with_me(pid) or assignee = my_person(ws) or creator = auth.uid())
  );
$$;

create or replace function public.can_see_task(tid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select task_visible(t.workspace_id, t.project_id, t.assignee_id, t.created_by)
                   from tasks t where t.id = tid), false);
$$;

-- a folder row is visible if it's shared, holds a shared sub-folder, or holds one of my tasks
create or replace function public.can_see_project(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from projects p join domains d on d.id = p.domain_id
    where p.id = pid and (
      is_owner(p.workspace_id)
      or (d.slug <> 'personal' and is_member(p.workspace_id) and (
            shared_with_me(p.id)
         or exists (select 1 from projects c where c.parent_id = p.id and shared_with_me(c.id))
         or exists (select 1 from tasks t where t.project_id = p.id
                    and (t.assignee_id = my_person(p.workspace_id) or t.created_by = auth.uid()))
      ))
    )
  );
$$;

-- ───────── 4. Personal is never shared ─────────
create or replace function public.guard_personal_share()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_personal_project(new.project_id) then
    raise exception 'Personal folders can never be shared.';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_personal_share on public.folder_shares;
create trigger guard_personal_share before insert or update on public.folder_shares
  for each row execute function public.guard_personal_share();

create or replace function public.guard_personal_tasks()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null and is_personal_project(new.project_id) and exists (
    select 1 from people pe
    where pe.id = new.assignee_id
      and (pe.invited_at is not null or exists (
            select 1 from workspace_members m
            where m.workspace_id = pe.workspace_id and m.user_id = pe.user_id and m.role <> 'owner'))
  ) then
    raise exception 'Personal tasks stay private: they can''t be assigned to team members.';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_personal_tasks on public.tasks;
create trigger guard_personal_tasks before insert or update on public.tasks
  for each row execute function public.guard_personal_tasks();

-- ───────── 5. Inbox: only tasks a team member gives to the owner ─────────
create or replace function public.route_to_inbox()
returns trigger language plpgsql security definer set search_path = public as $$
declare owner_person uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from workspace_members m
    where m.workspace_id = new.workspace_id and m.user_id = auth.uid() and m.role <> 'owner'
  ) then
    return new;
  end if;
  select id into owner_person from people where workspace_id = new.workspace_id and type = 'me';
  if new.assignee_id = owner_person and new.status <> 'done'
     and (tg_op = 'INSERT' or old.assignee_id is distinct from new.assignee_id) then
    new.in_inbox := true;
    new.sent_back_at := null;
    new.sent_back_note := null;
    new.inbox_from := coalesce((select name from people where workspace_id = new.workspace_id and user_id = auth.uid() limit 1), 'Team');
  end if;
  return new;
end;
$$;
drop trigger if exists route_to_inbox on public.tasks;
create trigger route_to_inbox before insert or update on public.tasks
  for each row execute function public.route_to_inbox();

-- ───────── 6. access rules (owner: everything, as before) ─────────
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
           where schemaname = 'public'
             and tablename = any (array['workspaces','domains','projects','people','people_domains','tasks',
                                        'task_links','task_notes','api_keys','goals','tags','task_tags',
                                        'time_entries','task_events','folder_shares'])
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

create policy "read workspace" on public.workspaces for select using (is_member(id));
create policy "owner updates workspace" on public.workspaces for update using (is_owner(id)) with check (is_owner(id));

-- members read, only the owner changes
create policy "read domains" on public.domains for select using (
  is_owner(workspace_id) or (slug <> 'personal' and is_member(workspace_id)
    and exists (select 1 from projects p where p.domain_id = domains.id and can_see_project(p.id))));
create policy "read projects" on public.projects for select using (can_see_project(id));
create policy "read people" on public.people for select using (is_member(workspace_id));
create policy "read people_domains" on public.people_domains for select using (is_member(workspace_id));
create policy "read goals" on public.goals for select using (is_member(workspace_id) and can_see_project(project_id));
create policy "read tags" on public.tags for select using (is_member(workspace_id));
create policy "members add tags" on public.tags for insert with check (is_member(workspace_id));
create policy "read folder_shares" on public.folder_shares for select
  using (is_owner(workspace_id) or person_id = my_person(workspace_id));

do $$
declare t text;
begin
  foreach t in array array['domains','projects','people','people_domains','goals','tags','folder_shares']
  loop
    if t <> 'tags' then
      execute format('create policy "owner adds %1$s" on public.%1$I for insert with check (is_owner(workspace_id))', t);
    end if;
    execute format('create policy "owner edits %1$s" on public.%1$I for update using (is_owner(workspace_id)) with check (is_owner(workspace_id))', t);
    execute format('create policy "owner deletes %1$s" on public.%1$I for delete using (is_owner(workspace_id))', t);
  end loop;
end $$;

create policy "owner manages api_keys" on public.api_keys for all
  using (is_owner(workspace_id)) with check (is_owner(workspace_id));

-- tasks
create policy "read tasks" on public.tasks for select
  using (task_visible(workspace_id, project_id, assignee_id, created_by));
create policy "add tasks" on public.tasks for insert with check (
  is_owner(workspace_id)
  or (is_member(workspace_id) and created_by = auth.uid()
      and not is_personal_project(project_id) and can_see_project(project_id)));
create policy "edit tasks" on public.tasks for update
  using (task_visible(workspace_id, project_id, assignee_id, created_by))
  with check (task_visible(workspace_id, project_id, assignee_id, created_by));
create policy "delete tasks" on public.tasks for delete
  using (is_owner(workspace_id) or (is_member(workspace_id) and created_by = auth.uid()));

-- things hanging off a task follow the task
do $$
declare t text;
begin
  foreach t in array array['task_links','task_notes','task_tags']
  loop
    execute format(
      'create policy "task %1$s" on public.%1$I for all
         using (is_member(workspace_id) and can_see_task(task_id))
         with check (is_member(workspace_id) and can_see_task(task_id))', t);
  end loop;
end $$;

-- time: members see and log only their own
create policy "time entries" on public.time_entries for all
  using (is_owner(workspace_id) or (is_member(workspace_id) and person_id = my_person(workspace_id)))
  with check (is_owner(workspace_id) or (is_member(workspace_id) and person_id = my_person(workspace_id)));

create policy "read task_events" on public.task_events for select
  using (is_owner(workspace_id) or (is_member(workspace_id) and task_id is not null and can_see_task(task_id)));

-- ───────── 7. who am I, and removing someone ─────────
create or replace function public.my_access()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('role', m.role, 'person_id', my_person(m.workspace_id))
  from workspace_members m where m.user_id = auth.uid()
  order by (m.role = 'owner') desc limit 1;
$$;
grant execute on function public.my_access() to authenticated;

create or replace function public.remove_member(p_person uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_user uuid;
begin
  select workspace_id, user_id into v_ws, v_user from people where id = p_person;
  if v_ws is null or not is_owner(v_ws) then raise exception 'Only the owner can remove access.'; end if;
  if v_user is not null and exists (select 1 from workspace_members
      where workspace_id = v_ws and user_id = v_user and role = 'owner') then
    raise exception 'The owner can''t be removed.';
  end if;
  update time_entries set running = false, ended_at = now(),
         minutes = greatest(1, round(extract(epoch from now() - started_at) / 60)::int)
   where person_id = p_person and running;
  if v_user is not null then
    delete from workspace_members where workspace_id = v_ws and user_id = v_user;
  end if;
  delete from folder_shares where person_id = p_person;
  update people set user_id = null, invited_at = null where id = p_person;
end;
$$;
revoke all on function public.remove_member(uuid) from public, anon;
grant execute on function public.remove_member(uuid) to authenticated;

-- ───────── 8. first sign-in: an invited email joins the owner's space ─────────
create or replace function public.bootstrap_workspace()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  ws uuid;
  d_personal uuid; d_nevonah uuid; d_tmr uuid;
  p uuid;
  v_email text;
  v_person uuid;
begin
  if uid is null then
    raise exception 'not signed in';
  end if;

  select workspace_id into ws from workspace_members where user_id = uid limit 1;
  if ws is not null then
    return ws;
  end if;

  -- invited by the owner? join their space as a team member
  select email into v_email from auth.users where id = uid;
  select pe.id, pe.workspace_id into v_person, ws from people pe
   where pe.type = 'person' and pe.invited_at is not null and pe.user_id is null
     and v_email is not null and lower(pe.email) = lower(v_email)
   order by pe.invited_at limit 1;
  if v_person is not null then
    insert into workspace_members (workspace_id, user_id, role) values (ws, uid, 'member')
      on conflict do nothing;
    update people set user_id = uid where id = v_person;
    return ws;
  end if;
  ws := null;

  insert into workspaces (name) values ('NEVONAH FLOW') returning id into ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, uid, 'owner');

  insert into domains (workspace_id, slug, name, emoji, color, sort_order)
    values (ws, 'personal', 'Personal', '💜', 'personal', 1) returning id into d_personal;
  insert into domains (workspace_id, slug, name, emoji, color, sort_order)
    values (ws, 'nevonah', 'Nevonah', '🩷', 'nevonah', 2) returning id into d_nevonah;
  insert into domains (workspace_id, slug, name, emoji, color, sort_order)
    values (ws, 'tmr', 'Chabad TMR', '🩵', 'tmr', 3) returning id into d_tmr;

  insert into projects (workspace_id, domain_id, name, emoji, sort_order) values
    (ws, d_personal, 'Kids & Family', '👨‍👩‍👧', 1),
    (ws, d_personal, 'Elianna', '🌸', 2),
    (ws, d_personal, 'Admin & Health', '📄', 3),
    (ws, d_nevonah, 'Clients', '🤝', 1),
    (ws, d_nevonah, 'Business Dev', '🚀', 2),
    (ws, d_nevonah, 'Team & Hiring', '👥', 3),
    (ws, d_tmr, 'Salesforce & Automations', '⚙️', 1),
    (ws, d_tmr, 'Finance & Payments', '💰', 2),
    (ws, d_tmr, 'Other', '📬', 3);

  insert into people (workspace_id, name, type, user_id) values (ws, 'Me', 'me', uid) returning id into p;
  insert into people_domains (workspace_id, person_id, domain_id)
    select ws, p, d.id from domains d where d.workspace_id = ws;

  insert into people (workspace_id, name, type) values (ws, 'Claude', 'ai') returning id into p;
  insert into people_domains (workspace_id, person_id, domain_id)
    select ws, p, d.id from domains d where d.workspace_id = ws;

  insert into people (workspace_id, name, type) values (ws, 'ChatGPT', 'ai') returning id into p;
  insert into people_domains (workspace_id, person_id, domain_id)
    select ws, p, d.id from domains d where d.workspace_id = ws;

  return ws;
end;
$$;
