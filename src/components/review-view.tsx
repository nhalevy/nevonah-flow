"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/lib/store";
import { BUCKET_STYLE } from "@/lib/buckets";
import { addDays, formatShortDate, weekStart } from "@/lib/dates";
import { folderOptionLabel, orderedFolders } from "@/lib/folders";
import { friendly } from "@/lib/time";
import { cn } from "@/lib/utils";
import { TIME_COLUMNS, WINDOW_LABEL, type Task, type TimeEntry, type WorkWindow } from "@/lib/types";
import { TaskRow } from "./task-row";

type Preset = "today" | "this_week" | "this_month" | "last_7" | "last_30" | "custom";
const PRESETS: { id: Preset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "this_week", label: "This week" },
  { id: "this_month", label: "This month" },
  { id: "last_7", label: "Last 7 days" },
  { id: "last_30", label: "Last 30 days" },
  { id: "custom", label: "Custom" },
];

function rangeFor(p: Preset, today: string): [string, string] {
  switch (p) {
    case "today":
      return [today, today];
    case "this_week":
      return [weekStart(today), today];
    case "last_7":
      return [addDays(today, -6), today];
    case "last_30":
      return [addDays(today, -29), today];
    default:
      return [`${today.slice(0, 8)}01`, today];
  }
}

interface TaskEvent {
  task_id: string | null;
  kind: "created" | "completed" | "rescheduled" | "inbox_received" | "inbox_accepted" | "sent_back";
  at: string;
  project_id: string | null;
  assignee_id: string | null;
  goal_id: string | null;
  task_title: string | null;
}

const select =
  "h-9 rounded-xl bg-card px-2.5 text-[13px] font-semibold shadow-[inset_0_0_0_1px_var(--input)] outline-none focus-visible:ring-2 focus-visible:ring-ring";
const card = "rounded-[20px] bg-card p-4 shadow-[0_1px_2px_rgba(35,33,43,.05)]";

/** The day a timestamp falls on, in the workspace's time zone. */
function dayOf(ts: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
}

/** Pick a range and filters; see what got done, what moved, what's waiting, and the hours. */
export function ReviewView() {
  const { today, workspace, domains, projects, projectById, goals, tags, taskTags, people, tasks, effective, goalProgress, timeVersion } = useStore();
  const supabase = useMemo(() => createClient(), []);

  const [preset, setPreset] = useState<Preset>("this_week");
  const [custom, setCustom] = useState<[string, string]>(() => rangeFor("this_week", today));
  const [domainId, setDomainId] = useState("");
  const [folderId, setFolderId] = useState("");
  const [goalId, setGoalId] = useState("");
  const [tagId, setTagId] = useState("");
  const [personId, setPersonId] = useState("");
  const [events, setEvents] = useState<TaskEvent[] | null>(null);
  const [entries, setEntries] = useState<TimeEntry[] | null>(null);

  const [from, to] = preset === "custom" ? custom : rangeFor(preset, today);

  useEffect(() => {
    let alive = true;
    // A day either side, then trimmed to the workspace's days below.
    const lo = new Date(`${addDays(from, -1)}T00:00:00Z`).toISOString();
    const hi = new Date(`${addDays(to, 2)}T00:00:00Z`).toISOString();
    Promise.all([
      supabase
        .from("task_events")
        .select("task_id, kind, at, project_id, assignee_id, goal_id, task_title")
        .eq("workspace_id", workspace.id)
        .gte("at", lo)
        .lt("at", hi)
        .order("at", { ascending: false })
        .limit(5000),
      supabase.from("time_entries").select(TIME_COLUMNS).gte("entry_date", from).lte("entry_date", to).eq("running", false),
    ]).then(([ev, te]) => {
      if (!alive) return;
      const inRange = ((ev.data ?? []) as TaskEvent[]).filter((e) => {
        const d = dayOf(e.at, workspace.timezone);
        return d >= from && d <= to;
      });
      setEvents(inRange);
      setEntries((te.data ?? []) as TimeEntry[]);
    });
    return () => {
      alive = false;
    };
  }, [supabase, workspace.id, workspace.timezone, from, to, timeVersion]);

  // ── filters ──
  const tagged = tagId ? new Set(taskTags.filter((tt) => tt.tag_id === tagId).map((tt) => tt.task_id)) : null;
  const folderOk = (pid: string | null) => {
    if (!pid) return !domainId && !folderId;
    const p = projectById.get(pid);
    if (domainId && p?.domain_id !== domainId) return false;
    if (folderId && pid !== folderId && p?.parent_id !== folderId) return false;
    return true;
  };
  const matches = (x: { task_id?: string | null; id?: string; project_id: string | null; assignee_id: string | null; goal_id: string | null }) => {
    const id = x.task_id ?? x.id ?? null;
    if (!folderOk(x.project_id)) return false;
    if (goalId && x.goal_id !== goalId) return false;
    if (personId && x.assignee_id !== personId) return false;
    if (tagged && (!id || !tagged.has(id))) return false;
    return true;
  };

  const ev = (events ?? []).filter(matches);
  const count = (k: TaskEvent["kind"]) => ev.filter((e) => e.kind === k).length;
  const openTasks = tasks.filter((t) => t.status !== "done" && matches(t));
  const dayPassed = openTasks.filter((t) => effective(t) === "passed" || (!!t.due_date && t.due_date < today));
  const dueInRange = openTasks.filter((t) => t.due_date && t.due_date >= from && t.due_date <= to && !dayPassed.includes(t));

  const time = (entries ?? []).filter(
    (e) =>
      folderOk(e.project_id) &&
      (!personId || e.person_id === personId) &&
      (!tagged || (!!e.task_id && tagged.has(e.task_id))) &&
      (!goalId || tasks.find((t) => t.id === e.task_id)?.goal_id === goalId),
  );
  const minutes = time.reduce((s, e) => s + e.minutes, 0);
  const billableMin = time.filter((e) => e.billable).reduce((s, e) => s + e.minutes, 0);

  const shownGoals = goals.filter((g) => (goalId ? g.id === goalId : folderOk(g.project_id) && (domainId || folderId)));
  const folderChoices = domainId ? orderedFolders(projects, domainId) : [];
  const goalChoices = goals.filter((g) => folderOk(g.project_id));
  const reviewPeople = people.filter((p) => p.is_active || p.type === "me");
  const loading = events === null || entries === null;

  return (
    <main className="flex max-w-4xl flex-col gap-5 px-4 pt-6 pb-10 md:px-8 md:pt-9 md:pl-4">
      <h1 className="text-2xl font-bold tracking-tight">🔍 Review</h1>

      {/* range + filters, in one place above everything */}
      <div className="flex flex-col gap-3">
        <div role="radiogroup" aria-label="Time range" className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={preset === p.id}
              onClick={() => {
                if (p.id === "custom") setCustom([from, to]);
                setPreset(p.id);
              }}
              className={cn(
                "rounded-full px-3 py-1.5 text-[13px] font-semibold",
                preset === p.id ? "bg-primary text-primary-foreground" : "bg-card text-secondary-foreground shadow-[inset_0_0_0_1px_var(--input)] hover:bg-accent",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        {preset === "custom" && (
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <input aria-label="From" type="date" value={custom[0]} onChange={(e) => setCustom([e.target.value, custom[1]])} className={select} />
            <span className="text-muted-foreground">to</span>
            <input aria-label="To" type="date" value={custom[1]} onChange={(e) => setCustom([custom[0], e.target.value])} className={select} />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Bucket"
            value={domainId}
            onChange={(e) => {
              setDomainId(e.target.value);
              setFolderId("");
              setGoalId("");
            }}
            className={select}
          >
            <option value="">All buckets</option>
            {domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.emoji} {d.name}
              </option>
            ))}
          </select>
          {domainId && (
            <select
              aria-label="Folder or client"
              value={folderId}
              onChange={(e) => {
                setFolderId(e.target.value);
                setGoalId("");
              }}
              className={select}
            >
              <option value="">All folders</option>
              {folderChoices.map(({ folder, depth }) => (
                <option key={folder.id} value={folder.id}>
                  {folderOptionLabel(folder, depth)}
                </option>
              ))}
            </select>
          )}
          {goalChoices.length > 0 && (
            <select aria-label="Goal" value={goalId} onChange={(e) => setGoalId(e.target.value)} className={select}>
              <option value="">Any goal</option>
              {goalChoices.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.emoji} {g.title}
                </option>
              ))}
            </select>
          )}
          {tags.length > 0 && (
            <select aria-label="Tag" value={tagId} onChange={(e) => setTagId(e.target.value)} className={select}>
              <option value="">Any tag</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  #{t.name}
                </option>
              ))}
            </select>
          )}
          <select aria-label="Person" value={personId} onChange={(e) => setPersonId(e.target.value)} className={select}>
            <option value="">👥 Everyone</option>
            {reviewPeople.map((p) => (
              <option key={p.id} value={p.id}>
                {p.type === "me" ? "Me" : p.type === "ai" ? `🤖 ${p.name}` : p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          {/* big numbers */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <Tile icon="✅" label="Completed" value={String(count("completed"))} />
            <Tile icon="➕" label="New tasks" value={String(count("created"))} />
            <Tile icon="🔁" label="Rescheduled" value={String(count("rescheduled"))} />
            <Tile icon="🗓" label="Day passed" value={String(dayPassed.length)} sub="open now" />
            <Tile icon="⏱" label="Time logged" value={friendly(minutes)} sub={`💵 ${friendly(billableMin)} billable`} />
            <Tile icon="📥" label="Inbox" value={`${count("inbox_received")}`} sub={`${count("inbox_accepted")} accepted`} />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <CompletedChart events={ev.filter((e) => e.kind === "completed")} from={from} to={to} timeZone={workspace.timezone} today={today} />
            <TimeByBucket entries={time} />
          </div>

          {shownGoals.length > 0 && (
            <section className={cn(card, "flex flex-col gap-3")} aria-labelledby="rv-goals">
              <h2 id="rv-goals" className="text-sm font-bold">
                🎯 Goals
              </h2>
              {shownGoals.map((g) => {
                const { done, total } = goalProgress(g.id);
                const pct = total ? Math.round((done / total) * 100) : 0;
                return (
                  <div key={g.id} className="flex flex-col gap-1">
                    <div className="flex items-baseline gap-2 text-sm">
                      <span className="font-semibold">
                        {g.emoji} {g.title}
                      </span>
                      <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                        {done}/{total} done
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${pct}% done`}>
                      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          <OpenList title="🗓 Day passed" hint="Open tasks whose day went by. Pick a new one." list={dayPassed} />
          <OpenList title="📅 Due in this range" list={dueInRange} />
          <EventList title="✅ Completed" list={ev.filter((e) => e.kind === "completed")} />
          <EventList title="➕ New tasks" list={ev.filter((e) => e.kind === "created")} />
        </>
      )}
    </main>
  );
}

function Tile({ icon, label, value, sub }: { icon: string; label: string; value: string; sub?: string }) {
  return (
    <div className={cn(card, "flex flex-col gap-0.5")}>
      <span className="text-xs font-semibold text-muted-foreground">
        <span aria-hidden="true">{icon}</span> {label}
      </span>
      <span className="text-3xl font-bold tracking-tight tabular-nums">{value}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </div>
  );
}

/** Completed per day (per week for long ranges). One series: no legend, the title names it. */
function CompletedChart({ events, from, to, timeZone, today }: { events: TaskEvent[]; from: string; to: string; timeZone: string; today: string }) {
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 400; d = addDays(d, 1)) days.push(d);
  const byWeek = days.length > 35;
  const buckets = new Map<string, number>();
  for (const d of days) buckets.set(byWeek ? weekStart(d) : d, 0);
  for (const e of events) {
    const d = dayOf(e.at, timeZone);
    const key = byWeek ? weekStart(d) : d;
    if (buckets.has(key)) buckets.set(key, buckets.get(key)! + 1);
  }
  const bars = [...buckets.entries()];
  const max = Math.max(1, ...bars.map(([, n]) => n));

  return (
    <section className={cn(card, "flex flex-col gap-3")} aria-labelledby="rv-done-chart">
      <h2 id="rv-done-chart" className="text-sm font-bold">
        Completed {byWeek ? "per week" : "per day"}
      </h2>
      {bars.length === 1 ? (
        <p className="text-sm text-muted-foreground">{bars[0][1]} completed {from === today ? "today" : "that day"}.</p>
      ) : (
        <div className="flex h-36 items-end gap-[2px] border-b border-border/70 pt-5" role="list">
          {bars.map(([d, n]) => {
            const label = `${byWeek ? "Week of " : ""}${formatShortDate(d, today)}: ${n} completed`;
            return (
              <div key={d} role="listitem" aria-label={label} className="group relative flex h-full min-w-0 flex-1 items-end justify-center">
                {/* hit target is the full column; the bar is the mark */}
                <div
                  className="w-full max-w-7 rounded-t-[4px] bg-primary/80 transition-colors group-hover:bg-primary"
                  style={{ height: n ? `${(n / max) * 100}%` : "2px", opacity: n ? 1 : 0.25 }}
                />
                <span className="pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-lg bg-foreground px-2 py-1 text-[11px] whitespace-nowrap text-background group-hover:block">
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {bars.length > 1 && (
        <div className="flex justify-between text-[11px] text-muted-foreground">
          <span>{formatShortDate(bars[0][0], today)}</span>
          <span>max {max}</span>
          <span>{formatShortDate(bars[bars.length - 1][0], today)}</span>
        </div>
      )}
    </section>
  );
}

/** Hours per bucket, billable vs not, one row per bucket (buckets never mixed). */
function TimeByBucket({ entries }: { entries: TimeEntry[] }) {
  const { domains, projectById } = useStore();
  const rows = domains
    .map((d) => {
      const list = entries.filter((e) => e.project_id && projectById.get(e.project_id)?.domain_id === d.id);
      const bill = list.filter((e) => e.billable).reduce((s, e) => s + e.minutes, 0);
      const all = list.reduce((s, e) => s + e.minutes, 0);
      return { d, bill, rest: all - bill, all };
    })
    .filter((r) => r.all > 0);
  const max = Math.max(1, ...rows.map((r) => r.all));

  return (
    <section className={cn(card, "flex flex-col gap-3")} aria-labelledby="rv-time-chart">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="rv-time-chart" className="text-sm font-bold">
          Time by bucket
        </h2>
        {rows.length > 0 && (
          <span className="ml-auto flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="size-2.5 rounded-[3px] bg-foreground/70" aria-hidden="true" /> 💵 billable
            </span>
            <span className="flex items-center gap-1">
              <span className="size-2.5 rounded-[3px] bg-foreground/20" aria-hidden="true" /> not billable
            </span>
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No time logged in this range.</p>
      ) : (
        rows.map(({ d, bill, rest, all }) => (
          <div key={d.id} className="flex flex-col gap-1">
            <div className="flex items-baseline gap-2 text-[13px]">
              <span className="font-semibold">
                {d.emoji} {d.name}
              </span>
              <span className="ml-auto tabular-nums">{friendly(all)}</span>
              {bill > 0 && <span className="text-xs tabular-nums text-muted-foreground">💵 {friendly(bill)}</span>}
            </div>
            <div className="flex h-3 gap-[2px]" style={{ width: `${(all / max) * 100}%` }}>
              {bill > 0 && (
                <div
                  title={`Billable: ${friendly(bill)}`}
                  className={cn("h-full rounded-l-[4px]", rest === 0 && "rounded-r-[4px]", BUCKET_STYLE[d.slug].dot)}
                  style={{ flex: bill }}
                />
              )}
              {rest > 0 && (
                <div
                  title={`Not billable: ${friendly(rest)}`}
                  className={cn("h-full rounded-r-[4px] opacity-35", bill === 0 && "rounded-l-[4px]", BUCKET_STYLE[d.slug].dot)}
                  style={{ flex: rest }}
                />
              )}
            </div>
          </div>
        ))
      )}
    </section>
  );
}

const QUICK: WorkWindow[] = ["today", "tomorrow", "this_week", "next_week"];

/** Open tasks: tap to open the panel, or move them with one tap. */
function OpenList({ title, hint, list }: { title: string; hint?: string; list: Task[] }) {
  const { setWindow } = useStore();
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, 5);
  return (
    <section className={cn(card, "flex flex-col gap-1")}>
      <h2 className="text-sm font-bold">
        {title} · {list.length}
      </h2>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-1 flex flex-col">
        {shown.map((t) => (
          <div key={t.id} className="flex flex-col gap-1 border-b border-border/50 pb-2 last:border-0">
            <TaskRow task={t} />
            <div role="group" aria-label={`Move ${t.title}`} className="flex flex-wrap gap-1 pl-10">
              {QUICK.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWindow(t.id, w)}
                  className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-secondary-foreground hover:bg-primary hover:text-primary-foreground"
                >
                  {WINDOW_LABEL[w]}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {list.length > 5 && (
        <button type="button" onClick={() => setAll(!all)} className="self-start text-xs font-semibold text-muted-foreground hover:text-foreground">
          {all ? "Show less" : `Show all ${list.length}`}
        </button>
      )}
    </section>
  );
}

/** Things that happened (completed / added). Open ones can be opened. */
function EventList({ title, list }: { title: string; list: TaskEvent[] }) {
  const { tasks, today, workspace, folderLabel, projectById } = useStore();
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, 5);
  return (
    <section className={cn(card, "flex flex-col gap-1")}>
      <h2 className="text-sm font-bold">
        {title} · {list.length}
      </h2>
      <div className="mt-1 flex flex-col">
        {shown.map((e, i) => {
          const open = e.task_id ? tasks.find((t) => t.id === e.task_id && t.status !== "done") : undefined;
          if (open) return <TaskRow key={`${e.task_id}-${i}`} task={open} />;
          return (
            <div key={`${e.task_id}-${i}`} className="flex items-baseline gap-2 px-3 py-2 text-sm">
              <span dir="auto" className="min-w-0 flex-1 truncate">
                {e.task_title}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {e.project_id && projectById.has(e.project_id) ? `${folderLabel(e.project_id)} · ` : ""}
                {formatShortDate(dayOf(e.at, workspace.timezone), today)}
              </span>
            </div>
          );
        })}
      </div>
      {list.length > 5 && (
        <button type="button" onClick={() => setAll(!all)} className="self-start text-xs font-semibold text-muted-foreground hover:text-foreground">
          {all ? "Show less" : `Show all ${list.length}`}
        </button>
      )}
    </section>
  );
}
