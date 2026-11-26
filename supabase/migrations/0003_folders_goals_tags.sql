-- ═══════════════════════════════════════════════════════════════════════
-- NEVONAH FLOW · Phase 1: client folders, goals, tags, task colours
-- Only ADDS things. No existing task, folder or person is changed or removed.
-- Safe to run twice.
-- ═══════════════════════════════════════════════════════════════════════

-- ───────── 0. Backup (a private schema the app/API cannot see) ─────────
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['workspaces','domains','projects','people','people_domains','tasks','task_links','task_notes']
  loop
    execute format('create table if not exists backup.%1$s_before_phase1 as table public.%1$I', t);
  end loop;
end $$;

-- ───────── 1. Folders: one level of sub-folders (client folders) ─────────
alter table public.projects
  add column if not exists parent_id     uuid references public.projects(id) on delete restrict,
  add column if not exists is_client_hub boolean not null default false;

create index if not exists projects_parent_idx on public.projects(parent_id);

-- A sub-folder must sit in the same workspace + bucket as its parent, and only one level deep.
create or replace function public.check_project_parent()
returns trigger language plpgsql as $$
declare par record;
begin
  if new.parent_id is null then return new; end if;
  if new.parent_id = new.id then raise exception 'a folder cannot be inside itself'; end if;
  select workspace_id, domain_id, parent_id into par from public.projects where id = new.parent_id;
  if par is null or par.workspace_id <> new.workspace_id or par.domain_id <> new.domain_id then
    raise exception 'a sub-folder must be in the same bucket as its parent';
  end if;
  if par.parent_id is not null then raise exception 'folders go only one level deep'; end if;
  if exists (select 1 from public.projects c where c.parent_id = new.id) then
    raise exception 'a folder with sub-folders cannot itself be a sub-folder';
  end if;
  return new;
end;
$$;

drop trigger if exists projects_parent_check on public.projects;
create trigger projects_parent_check before insert or update of parent_id, domain_id on public.projects
for each row execute function public.check_project_parent();

-- Mark Nevonah's existing "Clients" folder as the place new client folders go
-- (creates one only if it's missing).
update public.projects p set is_client_hub = true
from public.domains d
where p.domain_id = d.id and d.slug = 'nevonah' and p.parent_id is null and p.name ilike 'clients'
  and not exists (select 1 from public.projects x where x.workspace_id = p.workspace_id and x.is_client_hub);

insert into public.projects (workspace_id, domain_id, name, emoji, sort_order, is_client_hub)
select d.workspace_id, d.id, 'Clients', '🤝', 0, true
from public.domains d
where d.slug = 'nevonah'
  and not exists (select 1 from public.projects x where x.workspace_id = d.workspace_id and x.is_client_hub);

-- ───────── 2. Settings: starter checklist + Drive placeholder ─────────
alter table public.workspaces
  add column if not exists client_checklist      text[]  not null
    default array['Intake call', 'Proposal', 'Contract signed', 'Kickoff meeting'],
  add column if not exists client_drive_enabled  boolean not null default false, -- placeholder, not connected yet
  add column if not exists client_drive_folder   text;                           -- placeholder, not connected yet

-- ───────── 3. Goals (optional, per folder) ─────────
create table if not exists public.goals (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id   uuid not null references public.projects(id) on delete cascade,
  title        text not null check (length(trim(title)) > 0),
  emoji        text not null default '🎯',
  sort_order   double precision not null default extract(epoch from now()),
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists goals_project_idx on public.goals(project_id);

-- ───────── 4. Tasks: colour + goal ─────────
alter table public.tasks
  add column if not exists color   text check (color in ('red','orange','yellow','green','teal','blue','purple','pink')),
  add column if not exists goal_id uuid references public.goals(id) on delete set null;
create index if not exists tasks_goal_idx on public.tasks(goal_id);

-- A goal belongs to one folder: if a task moves to another folder, its goal link is dropped.
create or replace function public.check_task_goal()
returns trigger language plpgsql as $$
begin
  if new.goal_id is not null
     and not exists (select 1 from public.goals g where g.id = new.goal_id and g.project_id = new.project_id) then
    new.goal_id := null;
  end if;
  return new;
end;
$$;
drop trigger if exists tasks_goal_check on public.tasks;
create trigger tasks_goal_check before insert or update of goal_id, project_id on public.tasks
for each row execute function public.check_task_goal();

-- ───────── 5. Tags (one shared list, each with a colour) ─────────
create table if not exists public.tags (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name         text not null check (length(trim(name)) > 0),
  color        text not null default 'blue'
               check (color in ('red','orange','yellow','green','teal','blue','purple','pink','gray')),
  created_at   timestamptz not null default now()
);
create unique index if not exists tags_name_unique on public.tags(workspace_id, lower(name));

create table if not exists public.task_tags (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  task_id      uuid not null references public.tasks(id) on delete cascade,
  tag_id       uuid not null references public.tags(id) on delete cascade,
  primary key (task_id, tag_id)
);
create index if not exists task_tags_tag_idx on public.task_tags(tag_id);

-- ───────── 6. Security: same rule as every other table ─────────
alter table public.goals     enable row level security;
alter table public.tags      enable row level security;
alter table public.task_tags enable row level security;

do $$
declare t text;
begin
  foreach t in array array['goals','tags','task_tags']
  loop
    execute format('drop policy if exists "members manage %1$s" on public.%1$I', t);
    execute format(
      'create policy "members manage %1$s" on public.%1$I for all
         using (public.is_member(workspace_id))
         with check (public.is_member(workspace_id));', t);
  end loop;
end $$;

-- ───────── 7. New workspaces get a Clients hub too ─────────
create or replace function public.mark_client_hub()
returns trigger language plpgsql as $$
begin
  if new.parent_id is null and new.name = 'Clients'
     and exists (select 1 from public.domains d where d.id = new.domain_id and d.slug = 'nevonah')
     and not exists (select 1 from public.projects x where x.workspace_id = new.workspace_id and x.is_client_hub) then
    new.is_client_hub := true;
  end if;
  return new;
end;
$$;
drop trigger if exists projects_mark_hub on public.projects;
create trigger projects_mark_hub before insert on public.projects
for each row execute function public.mark_client_hub();
