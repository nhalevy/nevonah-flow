export type Status = "not_started" | "in_progress" | "waiting" | "blocked" | "done";
export type WorkWindow = "today" | "tomorrow" | "this_week" | "next_week" | "someday";
export type RepeatRule = "daily" | "weekly" | "biweekly" | "monthly";
export type PersonType = "me" | "person" | "org" | "ai";
export type BucketSlug = "personal" | "nevonah" | "tmr";
export type TaskColor = "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "purple" | "pink";
export type TagColor = TaskColor | "gray";

export interface Workspace {
  id: string;
  name: string;
  timezone: string;
  send_from_email: string | null;
  client_checklist: string[];
  client_drive_enabled: boolean;
  client_drive_folder: string | null;
}

export interface Domain {
  id: string;
  slug: BucketSlug;
  name: string;
  emoji: string;
  sort_order: number;
}

export interface Project {
  id: string;
  domain_id: string;
  name: string;
  emoji: string;
  sort_order: number;
  archived_at: string | null;
  /** Set on a sub-folder (e.g. a client inside Nevonah → Clients). Only one level deep. */
  parent_id: string | null;
  /** The folder where "+ New client" puts new client folders. */
  is_client_hub: boolean;
  /** Tasks in this folder count as billable unless the task says otherwise. */
  billable_default: boolean;
}

/** One block of recorded time. Rates can be added later (per person / folder) without changing this. */
export interface TimeEntry {
  id: string;
  workspace_id: string;
  task_id: string | null;
  project_id: string | null;
  /** The task's name when the time was recorded (kept even if the task is deleted). */
  task_title: string;
  person_id: string | null;
  entry_date: string; // YYYY-MM-DD
  started_at: string | null;
  ended_at: string | null;
  minutes: number;
  running: boolean;
  billable: boolean;
  note: string | null;
  created_at: string;
}

export interface Goal {
  id: string;
  project_id: string;
  title: string;
  emoji: string;
  sort_order: number;
  archived_at: string | null;
}

export interface Tag {
  id: string;
  name: string;
  color: TagColor;
}

export interface TaskTag {
  task_id: string;
  tag_id: string;
}

export interface Person {
  id: string;
  name: string;
  email: string | null;
  type: PersonType;
  is_active: boolean;
  /** Set once they sign in to the app (team member, or the owner on her own "me" card). */
  user_id: string | null;
  /** Invited to the app by the owner (waiting for their first sign-in until user_id is set). */
  invited_at: string | null;
}

export type Role = "owner" | "member";

/** A folder the owner shared with a team member (a parent folder includes its sub-folders). */
export interface FolderShare {
  person_id: string;
  project_id: string;
}

export interface PersonDomain {
  person_id: string;
  domain_id: string;
}

export interface Task {
  id: string;
  workspace_id: string;
  project_id: string;
  assignee_id: string | null;
  waiting_on_id: string | null;
  title: string;
  status: Status;
  work_window: WorkWindow;
  window_set_on: string; // YYYY-MM-DD
  due_date: string | null;
  follow_up_date: string | null;
  brief: string | null;
  repeat_rule: RepeatRule | null;
  color: TaskColor | null;
  goal_id: string | null;
  /** Created by someone else (Claude, a teammate): waits in the Inbox until accepted. */
  in_inbox: boolean;
  /** null = follow the folder's "billable by default". */
  billable: boolean | null;
  inbox_from: string | null;
  sent_back_note: string | null;
  sent_back_at: string | null;
  sort_order: number;
  completed_at: string | null;
  /** The app user who created it (null for Claude / imports). */
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskLink {
  id: string;
  task_id: string;
  title: string | null;
  url: string;
  provider: string;
  created_at: string;
}

export interface TaskNote {
  id: string;
  task_id: string;
  body: string;
  created_at: string;
}

export interface WorkspaceData {
  /** The owner sees everything; a team member sees only what was shared with them. */
  role: Role;
  /** My own card in People (for a team member, their card; shown as "Me"). */
  myPersonId: string | null;
  /** The owner's card (tasks given to it by a team member land in her Inbox). */
  ownerPersonId: string | null;
  shares: FolderShare[];
  workspace: Workspace;
  domains: Domain[];
  projects: Project[];
  people: Person[];
  peopleDomains: PersonDomain[];
  /** Open tasks on Neta's list (not in the Inbox, not sent back). */
  tasks: Task[];
  /** Waiting in the Inbox for Accept / Send back / Delete. */
  inbox: Task[];
  /** Sent back to whoever created them, with a note. */
  sentBack: Task[];
  goals: Goal[];
  tags: Tag[];
  taskTags: TaskTag[];
  /** My running timer, if any. */
  running: TimeEntry | null;
  /** Finished tasks per goal (finished tasks aren't loaded, so we keep just the count). */
  doneByGoal: Record<string, number>;
}

/** Placeholder name for a task created straight into the details panel; the panel selects it so you can type over it. */
export const NEW_TASK_TITLE = "New task";

export const TASK_COLUMNS =
  "id, workspace_id, project_id, assignee_id, waiting_on_id, title, status, work_window, window_set_on, due_date, follow_up_date, brief, repeat_rule, color, goal_id, billable, in_inbox, inbox_from, sent_back_note, sent_back_at, sort_order, completed_at, created_by, created_at, updated_at";

export const STATUS_LABEL: Record<Status, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  waiting: "Waiting",
  blocked: "Blocked",
  done: "Done",
};

export const WINDOW_LABEL: Record<WorkWindow, string> = {
  today: "Today",
  tomorrow: "Tomorrow",
  this_week: "This week",
  next_week: "Next week",
  someday: "Someday",
};

export const REPEAT_LABEL: Record<RepeatRule, string> = {
  daily: "Every day",
  weekly: "Every week",
  biweekly: "Every 2 weeks",
  monthly: "Every month",
};

export const PROJECT_COLUMNS = "id, domain_id, name, emoji, sort_order, archived_at, parent_id, is_client_hub, billable_default";
export const TIME_COLUMNS =
  "id, workspace_id, task_id, project_id, task_title, person_id, entry_date, started_at, ended_at, minutes, running, billable, note, created_at";
export const PERSON_COLUMNS = "id, name, email, type, is_active, user_id, invited_at";
export const GOAL_COLUMNS = "id, project_id, title, emoji, sort_order, archived_at";
