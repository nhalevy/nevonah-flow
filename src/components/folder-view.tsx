"use client";

import { useState } from "react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { useOpenTask } from "@/lib/open-task";
import { BUCKET_STYLE } from "@/lib/buckets";
import { EFFECTIVE_RANK, type Effective } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { NEW_TASK_TITLE, WINDOW_LABEL, type Goal, type WorkWindow } from "@/lib/types";
import { TaskRow } from "./task-row";
import { NewFolderButton } from "./task-bits";

const GROUP_ORDER: Effective[] = ["passed", "today", "tomorrow", "this_week", "next_week", "someday"];
const GOAL_NUDGE = 3;

/** One folder (or client folder): its goals with progress, its sub-folders, and its tasks. */
export function FolderView({ id }: { id: string }) {
  const { projectById, domainById, childrenOf, goals, tasks, effective, updateProject, addTask, updateTask, clientHub } = useStore();
  const openTask = useOpenTask();
  const folder = projectById.get(id);
  const [goalFilter, setGoalFilter] = useState<string | null>(null);
  const [name, setName] = useState(folder?.name ?? "");
  const [newTitle, setNewTitle] = useState("");

  if (!folder) {
    return (
      <main className="px-6 py-10">
        <p className="text-sm text-muted-foreground">
          This folder doesn&apos;t exist anymore. <Link href="/" className="underline">Go home</Link>
        </p>
      </main>
    );
  }

  const domain = domainById.get(folder.domain_id);
  const parent = folder.parent_id ? projectById.get(folder.parent_id) : undefined;
  const style = BUCKET_STYLE[domain?.slug ?? "personal"];
  const subs = childrenOf(folder.id);
  const isHub = clientHub?.id === folder.id;
  const folderGoals = goals.filter((g) => g.project_id === folder.id);
  const activeGoal = goalFilter && folderGoals.some((g) => g.id === goalFilter) ? goalFilter : null;

  const open = tasks
    .filter((t) => t.status !== "done" && t.project_id === folder.id && (!activeGoal || t.goal_id === activeGoal))
    .map((t) => ({ t, e: effective(t) }))
    .sort((a, b) => EFFECTIVE_RANK[a.e] - EFFECTIVE_RANK[b.e] || a.t.sort_order - b.t.sort_order);

  function saveName() {
    const v = name.trim();
    if (v && v !== folder!.name) void updateProject(folder!.id, { name: v });
    else setName(folder!.name);
  }

  async function add(e: React.FormEvent, withDetails = false) {
    e.preventDefault();
    const title = newTitle.trim() || (withDetails ? NEW_TASK_TITLE : "");
    if (!title) return;
    setNewTitle("");
    const task = await addTask({ title, projectId: folder!.id });
    if (!task) return setNewTitle(title);
    // Adding while a goal is selected links the task to that goal.
    if (activeGoal) await updateTask(task.id, { goal_id: activeGoal });
    if (withDetails) openTask(task.id);
  }

  return (
    <main className="flex max-w-3xl flex-col gap-6 px-4 pt-6 pb-10 md:px-8 md:pt-9 md:pl-4">
      <nav aria-label="Where you are" className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground">
        {domain && (
          <Link href={`/b/${domain.slug}`} className={cn("rounded-full px-2.5 py-0.5 font-semibold", style.tint, style.ink)}>
            {domain.emoji} {domain.name}
          </Link>
        )}
        {parent && (
          <>
            <span aria-hidden="true">›</span>
            <Link href={`/f/${parent.id}`} className="font-semibold hover:text-foreground hover:underline">
              {parent.emoji} {parent.name}
            </Link>
          </>
        )}
      </nav>

      <header className="flex items-center gap-3">
        <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-2xl text-2xl", style.tint)} aria-hidden="true">
          {folder.emoji}
        </span>
        <label htmlFor="folder-name" className="sr-only">
          Folder name
        </label>
        <input
          id="folder-name"
          dir="auto"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="min-w-0 flex-1 rounded-lg bg-transparent text-2xl font-bold tracking-tight outline-none focus-visible:bg-card"
        />
        <button
          type="button"
          role="switch"
          aria-checked={folder.billable_default}
          onClick={() => updateProject(folder.id, { billable_default: !folder.billable_default })}
          title="Tasks here count as billable unless a task says otherwise"
          className={cn(
            "flex shrink-0 items-center gap-2 rounded-full py-1.5 pr-3 pl-1.5 text-xs font-semibold",
            folder.billable_default ? "bg-[#dff3e4] text-[#1f6b37]" : "bg-card text-muted-foreground shadow-[inset_0_0_0_1px_var(--input)]",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "flex h-5 w-9 items-center rounded-full p-0.5 transition-colors",
              folder.billable_default ? "justify-end bg-[#2f9e55]" : "justify-start bg-muted",
            )}
          >
            <span className="size-4 rounded-full bg-white shadow" />
          </span>
          💵 <span className="hidden sm:inline">Billable by default</span>
          <span className="sm:hidden">Billable</span>
        </button>
      </header>

      <GoalsSection folderId={folder.id} goals={folderGoals} activeGoal={activeGoal} onPick={setGoalFilter} solid={style.solid} />

      {(subs.length > 0 || !folder.parent_id) && (
        <section aria-labelledby="subs-h" className="flex flex-col gap-2.5">
          <div className="flex items-center">
            <h2 id="subs-h" className="text-xs font-bold tracking-[0.08em] text-muted-foreground">
              {isHub ? "CLIENTS" : "PROJECTS"}
            </h2>
            <NewFolderButton parent={folder} className="ml-auto bg-card" />
          </div>
          {subs.length === 0 && <p className="text-[13px] text-muted-foreground">No {isHub ? "clients" : "projects"} yet. Add your first one ↑</p>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {subs.map((c) => {
              const count = tasks.filter((t) => t.project_id === c.id && t.status !== "done").length;
              return (
                <Link
                  key={c.id}
                  href={`/f/${c.id}`}
                  className="flex items-center gap-2 rounded-2xl bg-card px-3.5 py-3 shadow-[0_1px_2px_rgba(35,33,43,.05)] hover:bg-accent"
                >
                  <span aria-hidden="true">{c.emoji}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{c.name}</span>
                  <span className="text-xs text-muted-foreground">{count}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="tasks-h" className="flex flex-col gap-2 rounded-[20px] bg-card p-2.5 shadow-[0_1px_2px_rgba(35,33,43,.05)]">
        <h2 id="tasks-h" className="px-2 pt-1.5 text-xs font-bold tracking-[0.08em] text-muted-foreground">
          {activeGoal ? `TASKS FOR 🎯 ${folderGoals.find((g) => g.id === activeGoal)?.title.toUpperCase()}` : "TASKS"}
        </h2>
        <form onSubmit={(e) => add(e)} className="flex items-center gap-2 rounded-xl bg-accent py-1 pr-1 pl-3">
          <label htmlFor="folder-add" className="sr-only">
            Add a task here
          </label>
          <input
            id="folder-add"
            dir="auto"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={activeGoal ? "Add a task for this goal…" : "Add a task here…"}
            className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          <button type="button" onClick={(e) => add(e, true)} className="rounded-[9px] px-2.5 py-1.5 text-xs font-semibold text-secondary-foreground hover:bg-card">
            ✏️ Details
          </button>
          <button type="submit" className="rounded-[9px] bg-card px-3 py-1.5 text-xs font-semibold">
            Add
          </button>
        </form>
        {open.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">Nothing open here ✨</p>}
        {GROUP_ORDER.map((g) => {
          const group = open.filter((x) => x.e === g);
          if (!group.length) return null;
          return (
            <div key={g} className="flex flex-col">
              <span className="px-2 pt-2 pb-1 text-[11px] font-bold tracking-[0.08em] text-muted-foreground">
                {g === "passed" ? "🗓 DAY PASSED" : WINDOW_LABEL[g as WorkWindow].toUpperCase()}
              </span>
              {group.map((x) => (
                <TaskRow key={x.t.id} task={x.t} showProject={false} showWindow={false} />
              ))}
            </div>
          );
        })}
      </section>
    </main>
  );
}

function GoalsSection({
  folderId,
  goals,
  activeGoal,
  onPick,
  solid,
}: {
  folderId: string;
  goals: Goal[];
  activeGoal: string | null;
  onPick: (id: string | null) => void;
  solid: string;
}) {
  const { addGoal } = useStore();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const g = await addGoal(folderId, title);
    if (g) {
      setTitle("");
      setAdding(false);
    }
  }

  return (
    <section aria-labelledby="goals-h" className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <h2 id="goals-h" className="text-xs font-bold tracking-[0.08em] text-muted-foreground">
          🎯 GOALS
        </h2>
        {activeGoal && (
          <button type="button" onClick={() => onPick(null)} className="text-xs font-semibold text-muted-foreground underline hover:text-foreground">
            Show all tasks
          </button>
        )}
      </div>

      {goals.map((g) => (
        <GoalRow key={g.id} goal={g} active={activeGoal === g.id} onPick={() => onPick(activeGoal === g.id ? null : g.id)} solid={solid} />
      ))}

      {adding ? (
        <form onSubmit={submit} className="flex flex-col gap-2 rounded-2xl bg-card p-3 shadow-[0_1px_2px_rgba(35,33,43,.05)]">
          {goals.length >= GOAL_NUDGE && (
            <p className="text-xs text-muted-foreground">
              You already have {goals.length} goals here. Three keeps things focused, but it&apos;s your call 🙂
            </p>
          )}
          <label htmlFor="goal-new" className="sr-only">
            New goal
          </label>
          <input
            id="goal-new"
            dir="auto"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
            placeholder="What are you aiming for?"
            className="h-10 rounded-xl bg-accent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex gap-2">
            <button type="submit" className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">
              Add goal
            </button>
            <button type="button" onClick={() => setAdding(false)} className="rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="rounded-2xl border-[1.5px] border-dashed px-4 py-3 text-left text-[13px] text-secondary-foreground hover:bg-card"
        >
          {goals.length === 0 ? "＋ Add a goal (optional): up to 3 keeps it focused" : "＋ Add a goal"}
        </button>
      )}
    </section>
  );
}

function GoalRow({ goal, active, onPick, solid }: { goal: Goal; active: boolean; onPick: () => void; solid: string }) {
  const { goalProgress, updateGoal, deleteGoal } = useStore();
  const { done, total } = goalProgress(goal.id);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const [title, setTitle] = useState(goal.title);

  return (
    <div
      className={cn(
        "group/goal flex flex-col gap-2 rounded-2xl bg-card p-3.5 shadow-[0_1px_2px_rgba(35,33,43,.05)]",
        active && "ring-2 ring-foreground/70",
      )}
    >
      <div className="flex items-center gap-2">
        <span aria-hidden="true">{goal.emoji}</span>
        <label htmlFor={`goal-${goal.id}`} className="sr-only">
          Goal name
        </label>
        <input
          id={`goal-${goal.id}`}
          dir="auto"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => (title.trim() && title !== goal.title ? updateGoal(goal.id, { title: title.trim() }) : setTitle(goal.title))}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="min-w-0 flex-1 rounded-md bg-transparent text-sm font-bold outline-none focus-visible:bg-accent"
        />
        <button type="button" onClick={onPick} aria-pressed={active} className="rounded-full px-2.5 py-1 text-xs font-semibold text-secondary-foreground hover:bg-accent">
          {active ? "Showing" : "Show tasks"}
        </button>
        <button
          type="button"
          aria-label={`Remove goal ${goal.title}`}
          onClick={() => window.confirm("Remove this goal? Its tasks stay, they just won't be linked.") && deleteGoal(goal.id)}
          className="rounded-md px-1.5 text-muted-foreground opacity-0 group-hover/goal:opacity-100 hover:text-foreground focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        >
          ✕
        </button>
      </div>
      <div
        role="progressbar"
        aria-label={`${goal.title} progress`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="h-2.5 overflow-hidden rounded-full bg-muted"
      >
        <div className={cn("h-full rounded-full transition-[width] duration-500", solid)} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-muted-foreground">
        {total === 0 ? "No tasks linked yet. Pick this goal in a task's panel." : `${done} of ${total} tasks done${done === total ? " 🎉" : ""}`}
      </span>
    </div>
  );
}
