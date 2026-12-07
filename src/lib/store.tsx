"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { loadWorkspace, splitInbox } from "./load";
import { OpenTaskProvider } from "./open-task";
import { previewData } from "./preview";
import { effectiveWindow, nextOccurrence, todayIn, windowForDate, type Effective } from "./dates";
import {
  GOAL_COLUMNS,
  PERSON_COLUMNS,
  PROJECT_COLUMNS,
  TASK_COLUMNS,
  TIME_COLUMNS,
  type TimeEntry,
  type Goal,
  type Tag,
  type TagColor,
  type Workspace,
  type Domain,
  type Person,
  type PersonType,
  type Project,
  type Task,
  type WorkWindow,
  type WorkspaceData,
} from "./types";

type TaskPatch = Partial<
  Pick<
    Task,
    | "title"
    | "project_id"
    | "assignee_id"
    | "waiting_on_id"
    | "status"
    | "work_window"
    | "window_set_on"
    | "due_date"
    | "follow_up_date"
    | "brief"
    | "repeat_rule"
    | "color"
    | "billable"
    | "goal_id"
    | "sort_order"
    | "completed_at"
  >
>;

type WorkspacePatch = Partial<
  Pick<Workspace, "send_from_email" | "client_checklist" | "client_drive_enabled" | "client_drive_folder">
>;

interface Store extends WorkspaceData {
  today: string;
  me: Person | undefined;
  // lookups
  projectById: Map<string, Project>;
  domainById: Map<string, Domain>;
  personById: Map<string, Person>;
  domainOfTask: (task: Task) => Domain | undefined;
  effective: (task: Task) => Effective;
  peopleForDomain: (domainId: string, opts?: { includeInactive?: boolean }) => Person[];
  isOnMyPlate: (task: Task) => boolean;
  goalById: Map<string, Goal>;
  tagById: Map<string, Tag>;
  tagsOfTask: (taskId: string) => Tag[];
  /** Sub-folders of a folder (e.g. the clients inside Clients). */
  childrenOf: (projectId: string) => Project[];
  /** "Clients → Acme" for a sub-folder, just "Clients" for a top folder. */
  folderLabel: (projectId: string) => string;
  clientHub: Project | undefined;
  goalProgress: (goalId: string) => { done: number; total: number };
  /** The task's own setting, or its folder's "billable by default". */
  billableOf: (task: Task) => boolean;
  /** Goes up whenever time entries change, so open views can refetch. */
  timeVersion: number;
  // actions
  addTask: (input: { title: string; projectId: string; workWindow?: WorkWindow }) => Promise<Task | null>;
  updateTask: (id: string, patch: TaskPatch) => Promise<void>;
  setWindow: (id: string, win: WorkWindow) => Promise<void>;
  complete: (id: string) => Promise<void>;
  doneForToday: (id: string) => Promise<void>;
  waitOn: (id: string, personId: string | null, followUp: string | null) => Promise<void>;
  backToMe: (id: string) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  // time
  startTimer: (taskId: string) => Promise<void>;
  stopTimer: (opts?: { endAt?: string }) => Promise<void>;
  addTimeEntry: (input: { task: Task; date: string; minutes: number; startedAt?: string; endedAt?: string; note?: string }) => Promise<void>;
  updateTimeEntry: (id: string, patch: Partial<Pick<TimeEntry, "entry_date" | "minutes" | "note" | "billable" | "started_at" | "ended_at">>) => Promise<void>;
  deleteTimeEntry: (id: string) => Promise<void>;
  // inbox
  acceptInbox: (id: string, input: { projectId: string; workWindow: WorkWindow }) => Promise<void>;
  sendBack: (id: string, note: string) => Promise<void>;
  returnToInbox: (id: string) => Promise<void>;
  addPerson: (input: { name: string; email?: string; type: PersonType; domainIds: string[] }) => Promise<Person | null>;
  updatePerson: (id: string, patch: Partial<Pick<Person, "name" | "email" | "type" | "is_active">>) => Promise<void>;
  setPersonDomains: (personId: string, domainIds: string[]) => Promise<void>;
  updateWorkspace: (patch: WorkspacePatch) => Promise<void>;
  // folders, goals, tags
  /** A new sub-folder (project) inside a top-level folder. In the Clients folder it is a client folder. */
  addFolder: (parentId: string, name: string, emoji?: string) => Promise<Project | null>;
  updateProject: (id: string, patch: Partial<Pick<Project, "name" | "emoji" | "billable_default">>) => Promise<void>;
  addGoal: (projectId: string, title: string) => Promise<Goal | null>;
  updateGoal: (id: string, patch: Partial<Pick<Goal, "title" | "emoji">>) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
  createTag: (name: string, color: TagColor) => Promise<Tag | null>;
  updateTag: (id: string, patch: Partial<Pick<Tag, "name" | "color">>) => Promise<void>;
  deleteTag: (id: string) => Promise<void>;
  setTaskTags: (taskId: string, tagIds: string[]) => Promise<void>;
  // team (owner only)
  isOwner: boolean;
  /** Folders shared with a person (a parent folder includes its sub-folders). */
  sharesOf: (personId: string) => string[];
  inviteMember: (personId: string, email: string, projectIds: string[]) => Promise<void>;
  setShares: (personId: string, projectIds: string[]) => Promise<void>;
  removeAccess: (personId: string) => Promise<void>;
  /** Owner only: a read-only look at the app as a team member sees it. */
  previewPerson: Person | undefined;
  startPreview: (personId: string) => void;
  exitPreview: () => void;
  reload: () => Promise<void>;
}

/** New client folders start with the checklist from Settings. Paused by Neta: folders start empty. */
export const CLIENT_CHECKLIST_ON = false;

const StoreContext = createContext<Store | null>(null);

const PREVIEW_BLOCKED = [
  "addTask", "updateTask", "setWindow", "complete", "doneForToday", "waitOn", "backToMe", "deleteTask",
  "startTimer", "stopTimer", "addTimeEntry", "updateTimeEntry", "deleteTimeEntry",
  "acceptInbox", "sendBack", "returnToInbox",
  "addPerson", "updatePerson", "setPersonDomains", "updateWorkspace",
  "addFolder", "updateProject", "addGoal", "updateGoal", "deleteGoal",
  "createTag", "updateTag", "deleteTag", "setTaskTags",
  "inviteMember", "setShares", "removeAccess",
] as const;
const NO_TAGS: Tag[] = [];

function findClientHub(projects: Project[], domains: Domain[]) {
  const live = projects.filter((p) => !p.archived_at && !p.parent_id);
  const nevonah = domains.find((d) => d.slug === "nevonah");
  return (
    live.find((p) => p.is_client_hub) ??
    live.find((p) => p.domain_id === nevonah?.id && p.name.trim().toLowerCase() === "clients")
  );
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside <StoreProvider>");
  return store;
}

export function StoreProvider({ initial, children }: { initial: WorkspaceData; children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const [raw, setData] = useState<WorkspaceData>(initial);
  // "See as …": the owner's data, filtered with the team member rules. Read-only.
  const [previewId, setPreviewId] = useState<string | null>(null);
  const data = useMemo(() => (previewId && raw.role === "owner" ? previewData(raw, previewId) : raw), [raw, previewId]);
  const previewPerson = useMemo(() => (previewId ? raw.people.find((p) => p.id === previewId) : undefined), [raw.people, previewId]);
  const [today, setToday] = useState(() => todayIn(initial.workspace.timezone));
  const tasksRef = useRef(data.tasks);
  const dataRef = useRef(data);
  useEffect(() => {
    tasksRef.current = data.tasks;
    dataRef.current = data;
  }, [data]);

  // Roll over at midnight / when the tab comes back.
  useEffect(() => {
    const tick = () => setToday(todayIn(data.workspace.timezone));
    const id = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [data.workspace.timezone]);

  const reload = useCallback(async () => {
    try {
      setData(await loadWorkspace(supabase));
    } catch (e) {
      toast.error(`Couldn't refresh: ${(e as Error).message}`);
    }
  }, [supabase]);

  const fail = useCallback(
    (message: string) => {
      toast.error(`Couldn't save: ${message}`);
      void reload();
    },
    [reload],
  );

  // ── lookups ──
  const projectById = useMemo(() => new Map(data.projects.map((p) => [p.id, p])), [data.projects]);
  const domainById = useMemo(() => new Map(data.domains.map((d) => [d.id, d])), [data.domains]);
  const personById = useMemo(() => new Map(data.people.map((p) => [p.id, p])), [data.people]);
  const me = useMemo(
    () => data.people.find((p) => p.id === data.myPersonId) ?? data.people.find((p) => p.type === "me"),
    [data.people, data.myPersonId],
  );
  const isOwner = data.role === "owner";

  const domainOfTask = useCallback(
    (task: Task) => {
      const project = projectById.get(task.project_id);
      return project ? domainById.get(project.domain_id) : undefined;
    },
    [projectById, domainById],
  );

  const effective = useCallback((task: Task) => effectiveWindow(task, today), [today]);

  const peopleForDomain = useCallback(
    (domainId: string, opts?: { includeInactive?: boolean }) => {
      const ids = new Set(data.peopleDomains.filter((pd) => pd.domain_id === domainId).map((pd) => pd.person_id));
      return data.people.filter((p) => (p.type === "me" || ids.has(p.id)) && (opts?.includeInactive || p.is_active));
    },
    [data.people, data.peopleDomains],
  );

  /** Mine to act on: assigned to me, to an AI helper, or to nobody — and not waiting on anyone. */
  const isOnMyPlate = useCallback(
    (task: Task) => {
      if (task.status === "waiting" || task.status === "done") return false;
      if (!isOwner) return !!me && task.assignee_id === me.id;
      if (!task.assignee_id) return true;
      const p = personById.get(task.assignee_id);
      return !p || p.type === "me" || p.type === "ai";
    },
    [personById, isOwner, me],
  );

  const goalById = useMemo(() => new Map(data.goals.map((g) => [g.id, g])), [data.goals]);
  const tagById = useMemo(() => new Map(data.tags.map((t) => [t.id, t])), [data.tags]);
  const tagsByTask = useMemo(() => {
    const m = new Map<string, Tag[]>();
    for (const tt of data.taskTags) {
      const tag = tagById.get(tt.tag_id);
      if (!tag) continue;
      const list = m.get(tt.task_id);
      if (list) list.push(tag);
      else m.set(tt.task_id, [tag]);
    }
    for (const list of m.values()) list.sort((a, b) => a.name.localeCompare(b.name));
    return m;
  }, [data.taskTags, tagById]);
  const tagsOfTask = useCallback((taskId: string) => tagsByTask.get(taskId) ?? NO_TAGS, [tagsByTask]);

  const childrenOf = useCallback(
    (projectId: string) => data.projects.filter((p) => p.parent_id === projectId && !p.archived_at),
    [data.projects],
  );
  const folderLabel = useCallback(
    (projectId: string) => {
      const p = projectById.get(projectId);
      if (!p) return "";
      const parent = p.parent_id ? projectById.get(p.parent_id) : undefined;
      return parent ? `${parent.name} → ${p.name}` : p.name;
    },
    [projectById],
  );
  // The folder where new client folders go: the flagged one, or else Nevonah's top-level "Clients" folder.
  const clientHub = useMemo(() => findClientHub(data.projects, data.domains), [data.projects, data.domains]);

  const goalProgress = useCallback(
    (goalId: string) => {
      const done = data.doneByGoal[goalId] ?? 0;
      const open = data.tasks.filter((t) => t.goal_id === goalId && t.status !== "done").length;
      return { done, total: done + open };
    },
    [data.doneByGoal, data.tasks],
  );

  const bumpGoal = useCallback((goalId: string | null, by: number) => {
    if (!goalId) return;
    setData((d) => ({ ...d, doneByGoal: { ...d.doneByGoal, [goalId]: Math.max(0, (d.doneByGoal[goalId] ?? 0) + by) } }));
  }, []);

  // ── task mutations ──
  const patchLocal = useCallback((id: string, patch: TaskPatch) => {
    setData((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  }, []);

  const updateTask = useCallback(
    async (id: string, patch: TaskPatch) => {
      // A goal belongs to one folder: moving the task drops the link (the database does the same).
      if (patch.project_id && patch.goal_id === undefined) {
        const task = tasksRef.current.find((t) => t.id === id);
        const goal = task?.goal_id ? dataRef.current.goals.find((g) => g.id === task.goal_id) : undefined;
        if (goal && goal.project_id !== patch.project_id) patch = { ...patch, goal_id: null };
      }
      const toOwnerInbox =
        dataRef.current.role === "member" && !!patch.assignee_id && patch.assignee_id === dataRef.current.ownerPersonId;
      patchLocal(id, patch);
      const { error } = await supabase.from("tasks").update(patch).eq("id", id);
      if (error) return fail(error.message);
      if (toOwnerInbox) {
        setData((d) => {
          const task = d.tasks.find((t) => t.id === id);
          return task ? { ...d, tasks: d.tasks.filter((t) => t.id !== id), inbox: [...d.inbox, { ...task, in_inbox: true }] } : d;
        });
        toast("📥 Sent to Neta's Inbox");
      }
    },
    [supabase, patchLocal, fail],
  );

  const addTask = useCallback(
    async ({ title, projectId, workWindow = "this_week" }: { title: string; projectId: string; workWindow?: WorkWindow }) => {
      const { data: row, error } = await supabase
        .from("tasks")
        .insert({
          workspace_id: data.workspace.id,
          project_id: projectId,
          assignee_id: me?.id ?? null,
          title: title.trim(),
          work_window: workWindow,
          window_set_on: today,
          sort_order: Date.now() / 1000,
        })
        .select(TASK_COLUMNS)
        .single();
      if (error) {
        fail(error.message);
        return null;
      }
      const task = row as Task;
      setData((d) => (task.in_inbox ? { ...d, inbox: [...d.inbox, task] } : { ...d, tasks: [...d.tasks, task] }));
      return task;
    },
    [supabase, data.workspace.id, me, today, fail],
  );

  const setWindow = useCallback(
    (id: string, win: WorkWindow) => updateTask(id, { work_window: win, window_set_on: today }),
    [updateTask, today],
  );

  const restore = useCallback(
    async (snapshot: Task, createdId?: string) => {
      setData((d) => ({
        ...d,
        tasks: [...d.tasks.filter((t) => t.id !== snapshot.id && t.id !== createdId), snapshot],
        taskTags: createdId ? d.taskTags.filter((tt) => tt.task_id !== createdId) : d.taskTags,
      }));
      const { id, ...fields } = snapshot;
      const { error } = await supabase
        .from("tasks")
        .update({
          status: fields.status,
          completed_at: fields.completed_at,
          work_window: fields.work_window,
          window_set_on: fields.window_set_on,
          waiting_on_id: fields.waiting_on_id,
          follow_up_date: fields.follow_up_date,
        })
        .eq("id", id);
      if (createdId) await supabase.from("tasks").delete().eq("id", createdId);
      if (error) fail(error.message);
    },
    [supabase, fail],
  );

  // ── time ──
  const [timeVersion, setTimeVersion] = useState(0);
  const bumpTime = useCallback(() => setTimeVersion((v) => v + 1), []);

  const billableOf = useCallback(
    (task: Task) => task.billable ?? projectById.get(task.project_id)?.billable_default ?? false,
    [projectById],
  );

  const stopTimer = useCallback(
    async ({ endAt }: { endAt?: string } = {}) => {
      const run = dataRef.current.running;
      if (!run?.started_at) return;
      const end = endAt ? new Date(endAt).getTime() : Date.now();
      const minutes = Math.max(0, Math.round((end - new Date(run.started_at).getTime()) / 60000));
      setData((d) => ({ ...d, running: null }));
      const { error } = await supabase
        .from("time_entries")
        .update({ running: false, ended_at: new Date(end).toISOString(), minutes })
        .eq("id", run.id);
      if (error) return fail(error.message);
      bumpTime();
      toast(`⏱ Logged ${minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`} on "${run.task_title}"`);
    },
    [supabase, fail, bumpTime],
  );

  const startTimer = useCallback(
    async (taskId: string) => {
      const task = tasksRef.current.find((t) => t.id === taskId);
      if (!task || !me) return;
      if (dataRef.current.running) await stopTimer();
      const startedAt = new Date().toISOString();
      const { data: row, error } = await supabase
        .from("time_entries")
        .insert({
          workspace_id: data.workspace.id,
          task_id: task.id,
          project_id: task.project_id,
          task_title: task.title,
          person_id: me.id,
          entry_date: today,
          started_at: startedAt,
          running: true,
          billable: billableOf(task),
        })
        .select(TIME_COLUMNS)
        .single();
      if (error) return fail(error.message);
      setData((d) => ({ ...d, running: row as TimeEntry }));
      bumpTime();
      if (task.status === "not_started") {
        setData((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === taskId ? { ...t, status: "in_progress" } : t)) }));
        await supabase.from("tasks").update({ status: "in_progress" }).eq("id", taskId);
      }
    },
    [supabase, me, today, data.workspace.id, billableOf, stopTimer, fail, bumpTime],
  );

  const addTimeEntry = useCallback(
    async ({ task, date, minutes, startedAt, endedAt, note }: { task: Task; date: string; minutes: number; startedAt?: string; endedAt?: string; note?: string }) => {
      const { error } = await supabase.from("time_entries").insert({
        workspace_id: data.workspace.id,
        task_id: task.id,
        project_id: task.project_id,
        task_title: task.title,
        person_id: me?.id ?? null,
        entry_date: date,
        started_at: startedAt ?? null,
        ended_at: endedAt ?? null,
        minutes,
        billable: billableOf(task),
        note: note?.trim() || null,
      });
      if (error) return fail(error.message);
      bumpTime();
    },
    [supabase, data.workspace.id, me, billableOf, fail, bumpTime],
  );

  const updateTimeEntry = useCallback(
    async (id: string, patch: Partial<Pick<TimeEntry, "entry_date" | "minutes" | "note" | "billable" | "started_at" | "ended_at">>) => {
      if (dataRef.current.running?.id === id) setData((d) => ({ ...d, running: d.running && { ...d.running, ...patch } }));
      const { error } = await supabase.from("time_entries").update(patch).eq("id", id);
      if (error) return fail(error.message);
      bumpTime();
    },
    [supabase, fail, bumpTime],
  );

  const deleteTimeEntry = useCallback(
    async (id: string) => {
      if (dataRef.current.running?.id === id) setData((d) => ({ ...d, running: null }));
      const { error } = await supabase.from("time_entries").delete().eq("id", id);
      if (error) return fail(error.message);
      bumpTime();
    },
    [supabase, fail, bumpTime],
  );

  const complete = useCallback(
    async (id: string) => {
      const task = tasksRef.current.find((t) => t.id === id);
      if (!task) return;
      if (dataRef.current.running?.task_id === id) await stopTimer();
      // Leaves the active lists right away.
      setData((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== id) }));
      bumpGoal(task.goal_id, 1);
      const { error } = await supabase
        .from("tasks")
        .update({ status: "done", completed_at: new Date().toISOString() })
        .eq("id", id);
      if (error) return fail(error.message);

      let createdId: string | undefined;
      if (task.repeat_rule) {
        const nextDue = nextOccurrence(task.repeat_rule, task.due_date ?? today);
        const { data: row, error: repeatError } = await supabase
          .from("tasks")
          .insert({
            workspace_id: task.workspace_id,
            project_id: task.project_id,
            assignee_id: task.assignee_id,
            title: task.title,
            brief: task.brief,
            repeat_rule: task.repeat_rule,
            color: task.color,
            goal_id: task.goal_id,
            due_date: nextDue,
            work_window: windowForDate(nextDue, today),
            window_set_on: today,
            sort_order: task.sort_order,
          })
          .select(TASK_COLUMNS)
          .single();
        if (repeatError) return fail(repeatError.message);
        const next = row as Task;
        createdId = next.id;
        const tagIds = dataRef.current.taskTags.filter((tt) => tt.task_id === id).map((tt) => tt.tag_id);
        setData((d) => ({
          ...d,
          tasks: [...d.tasks, next],
          taskTags: [...d.taskTags, ...tagIds.map((tag_id) => ({ task_id: next.id, tag_id }))],
        }));
        if (tagIds.length) {
          await supabase
            .from("task_tags")
            .insert(tagIds.map((tag_id) => ({ workspace_id: task.workspace_id, task_id: next.id, tag_id })));
        }
      }

      toast(task.repeat_rule ? "✅ Done — the next one is scheduled" : "✅ Done", {
        action: {
          label: "Undo",
          onClick: () => {
            bumpGoal(task.goal_id, -1);
            void restore(task, createdId);
          },
        },
      });
    },
    [supabase, today, fail, restore, bumpGoal, stopTimer],
  );

  const doneForToday = useCallback(
    async (id: string) => {
      const task = tasksRef.current.find((t) => t.id === id);
      if (!task) return;
      await updateTask(id, {
        work_window: "tomorrow",
        window_set_on: today,
        status: task.status === "not_started" ? "in_progress" : task.status,
      });
      toast("🌙 Nice work — continuing tomorrow", {
        action: { label: "Undo", onClick: () => void restore(task) },
      });
    },
    [updateTask, today, restore],
  );

  const waitOn = useCallback(
    async (id: string, personId: string | null, followUp: string | null) => {
      const task = tasksRef.current.find((t) => t.id === id);
      if (!task) return;
      await updateTask(id, { status: "waiting", waiting_on_id: personId, follow_up_date: followUp });
      const who = personId ? personById.get(personId)?.name : null;
      toast(`⏳ Waiting${who ? ` on ${who}` : ""}`, {
        action: { label: "Undo", onClick: () => void restore(task) },
      });
    },
    [updateTask, personById, restore],
  );

  const backToMe = useCallback(
    (id: string) =>
      updateTask(id, { status: "in_progress", waiting_on_id: null, work_window: "today", window_set_on: today }),
    [updateTask, today],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      // The panel closes by itself once the task is gone. Its logged hours stay on the timesheet.
      if (dataRef.current.running?.task_id === id) await stopTimer();
      setData((d) => ({
        ...d,
        tasks: d.tasks.filter((t) => t.id !== id),
        inbox: d.inbox.filter((t) => t.id !== id),
        sentBack: d.sentBack.filter((t) => t.id !== id),
        taskTags: d.taskTags.filter((tt) => tt.task_id !== id),
      }));
      const { error } = await supabase.from("tasks").delete().eq("id", id);
      if (error) fail(error.message);
      else toast("Task deleted");
    },
    [supabase, fail, stopTimer],
  );

  // ── inbox ──
  // Ids being moved right now, so a background refresh can't put them back for a moment.
  const handling = useRef(new Set<string>());

  const refreshInbox = useCallback(async () => {
    const { data: rows, error } = await supabase
      .from("tasks")
      .select(TASK_COLUMNS)
      .eq("workspace_id", data.workspace.id)
      .neq("status", "done")
      .or("in_inbox.eq.true,sent_back_at.not.is.null");
    if (error) return;
    const { inbox, sentBack } = splitInbox((rows ?? []) as Task[]);
    const keep = (t: Task) => !handling.current.has(t.id);
    setData((d) => ({ ...d, inbox: inbox.filter(keep), sentBack: sentBack.filter(keep) }));
  }, [supabase, data.workspace.id]);

  // New items from Claude show up when you come back to the tab, and every 2 minutes.
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && void refreshInbox();
    const id = window.setInterval(onVisible, 120_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshInbox]);

  // A team member's list changes when Neta assigns or shares something: refresh it the same way.
  const isMember = data.role === "member";
  useEffect(() => {
    if (!isMember) return;
    const onVisible = () => document.visibilityState === "visible" && void reload();
    const id = window.setInterval(onVisible, 120_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isMember, reload]);

  const acceptInbox = useCallback(
    async (id: string, { projectId, workWindow }: { projectId: string; workWindow: WorkWindow }) => {
      const task = dataRef.current.inbox.find((t) => t.id === id);
      if (!task) return;
      const patch = {
        in_inbox: false,
        sent_back_note: null,
        sent_back_at: null,
        project_id: projectId,
        work_window: workWindow,
        window_set_on: today,
      };
      handling.current.add(id);
      setData((d) => ({ ...d, inbox: d.inbox.filter((t) => t.id !== id), tasks: [...d.tasks, { ...task, ...patch }] }));
      const { error } = await supabase.from("tasks").update(patch).eq("id", id);
      handling.current.delete(id);
      if (error) fail(error.message);
      else toast(`✅ Added to your list`);
    },
    [supabase, today, fail],
  );

  const sendBack = useCallback(
    async (id: string, note: string) => {
      const task = dataRef.current.inbox.find((t) => t.id === id);
      if (!task) return;
      const patch = { in_inbox: false, sent_back_note: note.trim() || null, sent_back_at: new Date().toISOString() };
      handling.current.add(id);
      setData((d) => ({ ...d, inbox: d.inbox.filter((t) => t.id !== id), sentBack: [{ ...task, ...patch }, ...d.sentBack] }));
      const { error } = await supabase.from("tasks").update(patch).eq("id", id);
      handling.current.delete(id);
      if (error) fail(error.message);
      else toast(`↩️ Sent back${task.inbox_from ? ` to ${task.inbox_from}` : ""}`);
    },
    [supabase, fail],
  );

  const returnToInbox = useCallback(
    async (id: string) => {
      const task = dataRef.current.sentBack.find((t) => t.id === id);
      if (!task) return;
      const patch = { in_inbox: true, sent_back_at: null };
      handling.current.add(id);
      setData((d) => ({ ...d, sentBack: d.sentBack.filter((t) => t.id !== id), inbox: [...d.inbox, { ...task, ...patch }] }));
      const { error } = await supabase.from("tasks").update(patch).eq("id", id);
      handling.current.delete(id);
      if (error) fail(error.message);
    },
    [supabase, fail],
  );

  // ── people ──
  const addPerson = useCallback(
    async ({ name, email, type, domainIds }: { name: string; email?: string; type: PersonType; domainIds: string[] }) => {
      const { data: row, error } = await supabase
        .from("people")
        .insert({ workspace_id: data.workspace.id, name: name.trim(), email: email?.trim() || null, type })
        .select(PERSON_COLUMNS)
        .single();
      if (error) {
        fail(error.message);
        return null;
      }
      const person = row as Person;
      if (domainIds.length) {
        const links = domainIds.map((domain_id) => ({ workspace_id: data.workspace.id, person_id: person.id, domain_id }));
        const { error: linkError } = await supabase.from("people_domains").insert(links);
        if (linkError) fail(linkError.message);
      }
      setData((d) => ({
        ...d,
        people: [...d.people, person],
        peopleDomains: [...d.peopleDomains, ...domainIds.map((domain_id) => ({ person_id: person.id, domain_id }))],
      }));
      return person;
    },
    [supabase, data.workspace.id, fail],
  );

  const updatePerson = useCallback(
    async (id: string, patch: Partial<Pick<Person, "name" | "email" | "type" | "is_active">>) => {
      setData((d) => ({ ...d, people: d.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
      const { error } = await supabase.from("people").update(patch).eq("id", id);
      if (error) fail(error.message);
    },
    [supabase, fail],
  );

  const setPersonDomains = useCallback(
    async (personId: string, domainIds: string[]) => {
      setData((d) => ({
        ...d,
        peopleDomains: [
          ...d.peopleDomains.filter((pd) => pd.person_id !== personId),
          ...domainIds.map((domain_id) => ({ person_id: personId, domain_id })),
        ],
      }));
      const del = await supabase.from("people_domains").delete().eq("person_id", personId);
      if (del.error) return fail(del.error.message);
      if (domainIds.length) {
        const ins = await supabase
          .from("people_domains")
          .insert(domainIds.map((domain_id) => ({ workspace_id: data.workspace.id, person_id: personId, domain_id })));
        if (ins.error) fail(ins.error.message);
      }
    },
    [supabase, data.workspace.id, fail],
  );

  const updateWorkspace = useCallback(
    async (patch: WorkspacePatch) => {
      setData((d) => ({ ...d, workspace: { ...d.workspace, ...patch } }));
      const { error } = await supabase.from("workspaces").update(patch).eq("id", data.workspace.id);
      if (error) fail(error.message);
    },
    [supabase, data.workspace.id, fail],
  );

  // ── folders ──
  const addFolder = useCallback(
    async (parentId: string, name: string, emoji = "🗂️") => {
      const hub = dataRef.current.projects.find((p) => p.id === parentId && !p.parent_id);
      if (!hub || !name.trim()) return null;
      const isClient = findClientHub(dataRef.current.projects, dataRef.current.domains)?.id === hub.id;
      const { data: row, error } = await supabase
        .from("projects")
        .insert({
          workspace_id: data.workspace.id,
          domain_id: hub.domain_id,
          parent_id: hub.id,
          name: name.trim(),
          emoji,
          // projects.sort_order is an integer column: place after the hub's existing sub-folders.
          sort_order:
            dataRef.current.projects.filter((p) => p.parent_id === hub.id).reduce((m, p) => Math.max(m, p.sort_order ?? 0), 0) + 1,
        })
        .select(PROJECT_COLUMNS)
        .single();
      if (error) {
        fail(error.message);
        return null;
      }
      const folder = row as Project;
      setData((d) => ({ ...d, projects: [...d.projects, folder] }));

      // Starter checklist: the first step this week, the rest someday. Paused for now (CLIENT_CHECKLIST_ON).
      const steps = isClient && CLIENT_CHECKLIST_ON ? dataRef.current.workspace.client_checklist.map((x) => x.trim()).filter(Boolean) : [];
      if (steps.length) {
        const base = Date.now() / 1000;
        const { data: rows, error: taskError } = await supabase
          .from("tasks")
          .insert(
            steps.map((title, i) => ({
              workspace_id: data.workspace.id,
              project_id: folder.id,
              assignee_id: me?.id ?? null,
              title,
              work_window: i === 0 ? "this_week" : "someday",
              window_set_on: today,
              sort_order: base + i,
            })),
          )
          .select(TASK_COLUMNS);
        if (taskError) fail(taskError.message);
        else setData((d) => ({ ...d, tasks: [...d.tasks, ...((rows ?? []) as Task[])] }));
      }
      return folder;
    },
    [supabase, data.workspace.id, me, today, fail],
  );

  const updateProject = useCallback(
    async (id: string, patch: Partial<Pick<Project, "name" | "emoji" | "billable_default">>) => {
      setData((d) => ({ ...d, projects: d.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
      const { error } = await supabase.from("projects").update(patch).eq("id", id);
      if (error) fail(error.message);
    },
    [supabase, fail],
  );

  // ── goals ──
  const addGoal = useCallback(
    async (projectId: string, title: string) => {
      const { data: row, error } = await supabase
        .from("goals")
        .insert({ workspace_id: data.workspace.id, project_id: projectId, title: title.trim(), sort_order: Date.now() / 1000 })
        .select(GOAL_COLUMNS)
        .single();
      if (error) {
        fail(error.message);
        return null;
      }
      setData((d) => ({ ...d, goals: [...d.goals, row as Goal] }));
      return row as Goal;
    },
    [supabase, data.workspace.id, fail],
  );

  const updateGoal = useCallback(
    async (id: string, patch: Partial<Pick<Goal, "title" | "emoji">>) => {
      setData((d) => ({ ...d, goals: d.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
      const { error } = await supabase.from("goals").update(patch).eq("id", id);
      if (error) fail(error.message);
    },
    [supabase, fail],
  );

  const deleteGoal = useCallback(
    async (id: string) => {
      // Tasks stay; they just lose the goal link.
      setData((d) => ({
        ...d,
        goals: d.goals.filter((g) => g.id !== id),
        tasks: d.tasks.map((t) => (t.goal_id === id ? { ...t, goal_id: null } : t)),
      }));
      const { error } = await supabase.from("goals").delete().eq("id", id);
      if (error) fail(error.message);
    },
    [supabase, fail],
  );

  // ── tags ──
  const createTag = useCallback(
    async (name: string, color: TagColor) => {
      const clean = name.trim().replace(/^#/, "");
      if (!clean) return null;
      const existing = dataRef.current.tags.find((t) => t.name.toLowerCase() === clean.toLowerCase());
      if (existing) return existing;
      const { data: row, error } = await supabase
        .from("tags")
        .insert({ workspace_id: data.workspace.id, name: clean, color })
        .select("id, name, color")
        .single();
      if (error) {
        fail(error.message);
        return null;
      }
      setData((d) => ({ ...d, tags: [...d.tags, row as Tag].sort((a, b) => a.name.localeCompare(b.name)) }));
      return row as Tag;
    },
    [supabase, data.workspace.id, fail],
  );

  const updateTag = useCallback(
    async (id: string, patch: Partial<Pick<Tag, "name" | "color">>) => {
      setData((d) => ({ ...d, tags: d.tags.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
      const { error } = await supabase.from("tags").update(patch).eq("id", id);
      if (error) fail(error.message);
    },
    [supabase, fail],
  );

  const deleteTag = useCallback(
    async (id: string) => {
      setData((d) => ({ ...d, tags: d.tags.filter((t) => t.id !== id), taskTags: d.taskTags.filter((tt) => tt.tag_id !== id) }));
      const { error } = await supabase.from("tags").delete().eq("id", id);
      if (error) fail(error.message);
    },
    [supabase, fail],
  );

  const setTaskTags = useCallback(
    async (taskId: string, tagIds: string[]) => {
      const current = dataRef.current.taskTags.filter((tt) => tt.task_id === taskId).map((tt) => tt.tag_id);
      const add = tagIds.filter((id) => !current.includes(id));
      const remove = current.filter((id) => !tagIds.includes(id));
      setData((d) => ({
        ...d,
        taskTags: [...d.taskTags.filter((tt) => tt.task_id !== taskId), ...tagIds.map((tag_id) => ({ task_id: taskId, tag_id }))],
      }));
      if (remove.length) {
        const { error } = await supabase.from("task_tags").delete().eq("task_id", taskId).in("tag_id", remove);
        if (error) return fail(error.message);
      }
      if (add.length) {
        const { error } = await supabase
          .from("task_tags")
          .insert(add.map((tag_id) => ({ workspace_id: data.workspace.id, task_id: taskId, tag_id })));
        if (error) fail(error.message);
      }
    },
    [supabase, data.workspace.id, fail],
  );

  // ── team ──
  const sharesOf = useCallback(
    (personId: string) => data.shares.filter((sh) => sh.person_id === personId).map((sh) => sh.project_id),
    [data.shares],
  );

  const setShares = useCallback(
    async (personId: string, projectIds: string[]) => {
      const before = dataRef.current.shares.filter((sh) => sh.person_id === personId).map((sh) => sh.project_id);
      const add = projectIds.filter((id) => !before.includes(id));
      const remove = before.filter((id) => !projectIds.includes(id));
      setData((d) => ({
        ...d,
        shares: [...d.shares.filter((sh) => sh.person_id !== personId), ...projectIds.map((project_id) => ({ person_id: personId, project_id }))],
      }));
      if (remove.length) {
        const del = await supabase.from("folder_shares").delete().eq("person_id", personId).in("project_id", remove);
        if (del.error) return fail(del.error.message);
      }
      if (add.length) {
        const ins = await supabase
          .from("folder_shares")
          .insert(add.map((project_id) => ({ workspace_id: data.workspace.id, person_id: personId, project_id })));
        if (ins.error) return fail(ins.error.message);
      }
    },
    [supabase, data.workspace.id, fail],
  );

  const inviteMember = useCallback(
    async (personId: string, email: string, projectIds: string[]) => {
      const patch = { email: email.trim(), invited_at: new Date().toISOString() };
      setData((d) => ({ ...d, people: d.people.map((p) => (p.id === personId ? { ...p, ...patch } : p)) }));
      const { error } = await supabase.from("people").update(patch).eq("id", personId);
      if (error) return fail(error.message);
      await setShares(personId, projectIds);
      toast("✉️ Invited. Tell them to sign in with that email.");
    },
    [supabase, fail, setShares],
  );

  const removeAccess = useCallback(
    async (personId: string) => {
      setData((d) => ({
        ...d,
        shares: d.shares.filter((sh) => sh.person_id !== personId),
        people: d.people.map((p) => (p.id === personId ? { ...p, user_id: null, invited_at: null } : p)),
      }));
      const { error } = await supabase.rpc("remove_member", { p_person: personId });
      if (error) fail(error.message);
      else toast("Access removed. Their tasks and time stay with you.");
    },
    [supabase, fail],
  );

  // Folder, goal, tag, people and settings changes are the owner's (the database enforces it too).
  const ownerOnlyVoid = useCallback(async (): Promise<void> => {
    toast("🔒 Only Neta can change this.");
  }, []);
  const ownerOnly = useCallback(async (): Promise<null> => {
    await ownerOnlyVoid();
    return null;
  }, [ownerOnlyVoid]);

  const startPreview = useCallback((personId: string) => setPreviewId(personId), []);
  const exitPreview = useCallback(() => setPreviewId(null), []);
  // In the preview nothing can be changed: every action just says so.
  const previewStubs = useMemo(() => {
    const stub = async () => {
      toast("👀 This is a preview. Nothing changes here.");
      return null;
    };
    return Object.fromEntries(PREVIEW_BLOCKED.map((k) => [k, stub])) as unknown as Partial<Store>;
  }, []);

  const value: Store = {
    ...data,
    today,
    me,
    projectById,
    domainById,
    personById,
    domainOfTask,
    effective,
    peopleForDomain,
    isOnMyPlate,
    goalById,
    tagById,
    tagsOfTask,
    childrenOf,
    folderLabel,
    clientHub,
    goalProgress,
    addFolder: isOwner ? addFolder : ownerOnly,
    updateProject: isOwner ? updateProject : ownerOnlyVoid,
    addGoal: isOwner ? addGoal : ownerOnly,
    updateGoal: isOwner ? updateGoal : ownerOnlyVoid,
    deleteGoal: isOwner ? deleteGoal : ownerOnlyVoid,
    createTag,
    updateTag: isOwner ? updateTag : ownerOnlyVoid,
    deleteTag: isOwner ? deleteTag : ownerOnlyVoid,
    setTaskTags,
    addTask,
    updateTask,
    setWindow,
    complete,
    doneForToday,
    waitOn,
    backToMe,
    deleteTask,
    billableOf,
    timeVersion,
    startTimer,
    stopTimer,
    addTimeEntry,
    updateTimeEntry,
    deleteTimeEntry,
    acceptInbox,
    sendBack,
    returnToInbox,
    addPerson: isOwner ? addPerson : ownerOnly,
    updatePerson: isOwner ? updatePerson : ownerOnlyVoid,
    setPersonDomains: isOwner ? setPersonDomains : ownerOnlyVoid,
    updateWorkspace: isOwner ? updateWorkspace : ownerOnlyVoid,
    isOwner,
    sharesOf,
    inviteMember,
    setShares,
    removeAccess,
    previewPerson,
    startPreview,
    exitPreview,
    reload,
  };

  return (
    <StoreContext.Provider value={previewPerson ? { ...value, ...previewStubs } : value}>
      <OpenTaskProvider>{children}</OpenTaskProvider>
    </StoreContext.Provider>
  );
}
