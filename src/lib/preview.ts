import { peopleFor } from "./load";
import type { Task, WorkspaceData } from "./types";

/**
 * What a team member would see, worked out from the owner's data with the same rules the database uses:
 * never Personal; folders shared with them (a parent includes its sub-folders); tasks assigned to them;
 * tasks they created. Used only for the owner's read-only "See as …" preview.
 */
export function previewData(d: WorkspaceData, personId: string): WorkspaceData {
  const person = d.people.find((p) => p.id === personId);
  const uid = person?.user_id ?? null;
  const personal = new Set(d.domains.filter((x) => x.slug === "personal").map((x) => x.id));
  const projectById = new Map(d.projects.map((p) => [p.id, p]));
  const shared = new Set(d.shares.filter((s) => s.person_id === personId).map((s) => s.project_id));

  const isPersonal = (pid: string) => {
    const p = projectById.get(pid);
    return !p || personal.has(p.domain_id);
  };
  const sharedWith = (pid: string) => {
    const p = projectById.get(pid);
    return !!p && (shared.has(p.id) || (!!p.parent_id && shared.has(p.parent_id)));
  };
  const visible = (t: Task) =>
    !isPersonal(t.project_id) && (sharedWith(t.project_id) || t.assignee_id === personId || (!!uid && t.created_by === uid));
  const mine = (t: Task) => !!uid && t.created_by === uid && !isPersonal(t.project_id);

  const tasks = d.tasks.filter(visible);
  const inbox = d.inbox.filter(mine);
  const sentBack = d.sentBack.filter(mine);
  const all = [...tasks, ...inbox, ...sentBack];

  const projects = d.projects.filter(
    (p) =>
      !personal.has(p.domain_id) &&
      (sharedWith(p.id) ||
        d.projects.some((c) => c.parent_id === p.id && sharedWith(c.id)) ||
        all.some((t) => t.project_id === p.id)),
  );
  const projectIds = new Set(projects.map((p) => p.id));
  const taskIds = new Set(all.map((t) => t.id));

  return {
    ...d,
    role: "member",
    myPersonId: personId,
    people: peopleFor("member", d.people, personId),
    domains: d.domains.filter((x) => projects.some((p) => p.domain_id === x.id)),
    projects,
    tasks,
    inbox,
    sentBack,
    goals: d.goals.filter((g) => projectIds.has(g.project_id)),
    taskTags: d.taskTags.filter((tt) => taskIds.has(tt.task_id)),
    shares: d.shares.filter((s) => s.person_id === personId),
    running: null,
  };
}
