import type { SupabaseClient } from "@supabase/supabase-js";
import {
  GOAL_COLUMNS,
  PERSON_COLUMNS,
  PROJECT_COLUMNS,
  TASK_COLUMNS,
  TIME_COLUMNS,
  type FolderShare,
  type Person,
  type Role,
  type Task,
  type TimeEntry,
  type WorkspaceData,
} from "./types";

/**
 * A team member sees the People list from their own side: their card is "Me",
 * and the owner's card (stored as "me") becomes a normal person.
 */
export function peopleFor(role: Role, people: Person[], myPersonId: string | null): Person[] {
  if (role === "owner") return people;
  return people.map((p) => {
    if (p.id === myPersonId) return { ...p, type: "me" };
    if (p.type === "me") return { ...p, type: "person", name: p.name === "Me" ? "Neta" : p.name };
    return p;
  });
}

/** Inbox and sent-back tasks are kept apart so they never show up on Home, boards or search. */
export function splitInbox(all: Task[]) {
  const tasks: Task[] = [];
  const inbox: Task[] = [];
  const sentBack: Task[] = [];
  for (const t of all) (t.in_inbox ? inbox : t.sent_back_at ? sentBack : tasks).push(t);
  return { tasks, inbox, sentBack };
}

/** Loads everything the app needs (open tasks only). Works with the server or the browser client. */
export async function loadWorkspace(supabase: SupabaseClient): Promise<WorkspaceData> {
  const { data: workspaceId, error: bootError } = await supabase.rpc("bootstrap_workspace");
  if (bootError) throw new Error(bootError.message);
  const { data: access, error: accessError } = await supabase.rpc("my_access");
  if (accessError) throw new Error(accessError.message);
  const role: Role = access?.role === "member" ? "member" : "owner";

  const [ws, domains, projects, people, peopleDomains, tasks, goals, tags, taskTags, goalDone, running, shares] = await Promise.all([
    supabase
      .from("workspaces")
      .select("id, name, timezone, send_from_email, client_checklist, client_drive_enabled, client_drive_folder")
      .eq("id", workspaceId)
      .single(),
    supabase.from("domains").select("id, slug, name, emoji, sort_order").eq("workspace_id", workspaceId).order("sort_order"),
    supabase.from("projects").select(PROJECT_COLUMNS).eq("workspace_id", workspaceId).order("sort_order"),
    supabase.from("people").select(PERSON_COLUMNS).eq("workspace_id", workspaceId).order("created_at"),
    supabase.from("people_domains").select("person_id, domain_id").eq("workspace_id", workspaceId),
    supabase
      .from("tasks")
      .select(TASK_COLUMNS)
      .eq("workspace_id", workspaceId)
      .neq("status", "done")
      .order("sort_order"),
    supabase.from("goals").select(GOAL_COLUMNS).eq("workspace_id", workspaceId).is("archived_at", null).order("sort_order"),
    supabase.from("tags").select("id, name, color").eq("workspace_id", workspaceId).order("name"),
    supabase.from("task_tags").select("task_id, tag_id").eq("workspace_id", workspaceId),
    supabase.from("tasks").select("goal_id").eq("workspace_id", workspaceId).eq("status", "done").not("goal_id", "is", null),
    supabase.from("time_entries").select(TIME_COLUMNS).eq("workspace_id", workspaceId).eq("running", true),
    supabase.from("folder_shares").select("person_id, project_id").eq("workspace_id", workspaceId),
  ]);

  const all = [ws, domains, projects, people, peopleDomains, tasks, goals, tags, taskTags, goalDone, running, shares];
  const firstError = all.find((r) => r.error)?.error;
  if (firstError) throw new Error(firstError.message);

  const rawPeople = (people.data ?? []) as Person[];
  const ownerPersonId = rawPeople.find((p) => p.type === "me")?.id ?? null;
  const myPersonId: string | null = access?.person_id ?? (role === "owner" ? ownerPersonId : null);
  const doneByGoal: Record<string, number> = {};
  for (const row of (goalDone.data ?? []) as { goal_id: string }[]) doneByGoal[row.goal_id] = (doneByGoal[row.goal_id] ?? 0) + 1;

  return {
    role,
    myPersonId,
    ownerPersonId,
    shares: (shares.data ?? []) as FolderShare[],
    workspace: ws.data!,
    domains: domains.data ?? [],
    projects: projects.data ?? [],
    people: peopleFor(role, rawPeople, myPersonId),
    peopleDomains: peopleDomains.data ?? [],
    ...splitInbox((tasks.data ?? []) as Task[]),
    goals: goals.data ?? [],
    tags: tags.data ?? [],
    taskTags: taskTags.data ?? [],
    doneByGoal,
    running: ((running.data ?? []) as TimeEntry[]).find((e) => !!myPersonId && e.person_id === myPersonId) ?? null,
  } as WorkspaceData;
}
