-- Fix for Phase 4: the history log failed with "malformed array literal" when a task
-- was rescheduled, completed or moved in/out of the Inbox. Safe to run more than once.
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
    if new.in_inbox then kinds := array_append(kinds, 'inbox_received'); end if;
    if new.status = 'done' then kinds := array_append(kinds, 'completed'); end if;
  else
    if new.status = 'done' and old.status <> 'done' then kinds := array_append(kinds, 'completed'); end if;
    if new.status <> 'done' and not new.in_inbox and not old.in_inbox
       and (new.work_window is distinct from old.work_window
            or new.window_set_on is distinct from old.window_set_on
            or new.due_date is distinct from old.due_date) then
      kinds := array_append(kinds, 'rescheduled');
    end if;
    if old.in_inbox and not new.in_inbox then
      kinds := array_append(kinds, case when new.sent_back_at is not null then 'sent_back' else 'inbox_accepted' end);
    end if;
    if new.in_inbox and not old.in_inbox and old.sent_back_at is not null then
      kinds := array_append(kinds, 'inbox_received');
    end if;
  end if;

  foreach k in array kinds loop
    insert into task_events (workspace_id, task_id, kind, project_id, assignee_id, goal_id, task_title)
    values (new.workspace_id, new.id, k, new.project_id, new.assignee_id, new.goal_id, new.title);
  end loop;
  return null;
end;
$$;
