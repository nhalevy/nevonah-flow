-- Fix for Phase 5: the owner couldn't create a new folder ("new row violates row-level security policy
-- for table projects"). The read rule looked the folder up by id, and a brand-new folder can't find
-- itself yet. The owner check now comes first. Safe to run more than once.
drop policy if exists "read projects" on public.projects;
create policy "read projects" on public.projects for select
  using (is_owner(workspace_id) or can_see_project(id));
