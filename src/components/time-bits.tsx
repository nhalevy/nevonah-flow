"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/lib/store";
import { useOpenTask } from "@/lib/open-task";
import { formatShortDate } from "@/lib/dates";
import { LONG_TIMER_MINUTES, clock, friendly, minutesBetween, rangeIso, parseTime, timeOfDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { TIME_COLUMNS, type Task, type TimeEntry } from "@/lib/types";

/** Ticks once a second while `on`. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [on]);
  return now;
}

/** A datetime-local value ("YYYY-MM-DDTHH:MM") for a timestamp, in the browser's time zone. */
function toLocalInput(ms: number) {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

/** ▶ Start / ■ Stop for one task. */
export function TimerButton({ task, className }: { task: Task; className?: string }) {
  const { running, startTimer, stopTimer } = useStore();
  const mine = running?.task_id === task.id;
  const now = useNow(mine);
  return (
    <button
      type="button"
      onClick={() => (mine ? stopTimer() : startTimer(task.id))}
      aria-pressed={mine}
      className={cn(
        "flex h-9 items-center gap-2 rounded-xl px-4 text-sm font-semibold tabular-nums",
        mine ? "bg-[#e0607e] text-white" : "bg-primary text-primary-foreground",
        className,
      )}
    >
      {mine && running?.started_at ? (
        <>
          <span aria-hidden="true">■</span> Stop · {clock(running.started_at, now)}
        </>
      ) : (
        <>
          <span aria-hidden="true">▶</span> Start timer
        </>
      )}
    </button>
  );
}

const ACK_KEY = "nf-timer-ack";
function readAck(): { id: string; until: number } | null {
  try {
    return JSON.parse(window.localStorage.getItem(ACK_KEY) ?? "null");
  } catch {
    return null;
  }
}

/** Floating pill on every page while a timer runs. Asks "Still working on this?" after 3 hours. */
export function TimerPill() {
  const { running, stopTimer } = useStore();
  const openTask = useOpenTask();
  const now = useNow(!!running);
  // undefined until mounted (the clock only renders in the browser)
  const [ack, setAck] = useState<{ id: string; until: number } | null | undefined>(undefined);
  const [fixing, setFixing] = useState(false);
  const [endInput, setEndInput] = useState("");

  useEffect(() => {
    // Read the saved "keep going" choice once on the client.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAck(readAck());
  }, []);

  if (!running?.started_at || ack === undefined) return null;
  const started = new Date(running.started_at).getTime();
  const elapsedMin = minutesBetween(running.started_at, now);
  const ackedUntil = ack?.id === running.id ? ack.until : started + LONG_TIMER_MINUTES * 60000;
  const asking = now >= ackedUntil;

  function keepGoing() {
    const next = { id: running!.id, until: Date.now() + LONG_TIMER_MINUTES * 60000 };
    setAck(next);
    try {
      window.localStorage.setItem(ACK_KEY, JSON.stringify(next));
    } catch {}
  }

  async function saveFix() {
    const end = new Date(endInput).getTime();
    if (!endInput || Number.isNaN(end) || end <= started) return toast.error("The end time has to be after the start.");
    if (end > Date.now()) return toast.error("The end time can't be in the future.");
    setFixing(false);
    await stopTimer({ endAt: new Date(end).toISOString() });
  }

  return (
    <div
      role="status"
      className={cn(
        "fixed right-4 bottom-[92px] z-40 flex max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-2xl p-2 pl-3.5 shadow-[0_8px_30px_rgba(35,33,43,.18)] md:right-6 md:bottom-6",
        asking ? "bg-[#fff1d6] text-[#5b3d00]" : "bg-card",
      )}
    >
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className={cn(!asking && "animate-pulse")}>
          ⏱
        </span>
        <button
          type="button"
          onClick={() => running.task_id && openTask(running.task_id)}
          className="max-w-[200px] truncate text-left text-sm font-semibold hover:underline"
          title="Open task"
        >
          {running.task_title}
        </button>
        <span className="text-sm tabular-nums text-muted-foreground">{clock(running.started_at, now)}</span>
        <button
          type="button"
          onClick={() => stopTimer()}
          aria-label="Stop timer"
          className="ml-1 flex size-8 items-center justify-center rounded-xl bg-[#e0607e] text-xs text-white"
        >
          ■
        </button>
      </div>

      {asking && !fixing && (
        <div className="flex flex-wrap items-center gap-1.5 pr-1 pb-0.5">
          <span className="text-[13px] font-semibold">Still working on this? ({friendly(elapsedMin)})</span>
          <button type="button" onClick={keepGoing} className="rounded-lg bg-card px-2.5 py-1 text-xs font-semibold">
            Keep going
          </button>
          <button
            type="button"
            onClick={() => {
              setEndInput(toLocalInput(Math.min(Date.now(), started + 60 * 60000)));
              setFixing(true);
            }}
            className="rounded-lg bg-card px-2.5 py-1 text-xs font-semibold"
          >
            Stop &amp; fix time
          </button>
        </div>
      )}

      {fixing && (
        <div className="flex flex-wrap items-center gap-1.5 pr-1 pb-0.5">
          <label htmlFor="timer-end" className="text-[13px] font-semibold">
            I stopped at
          </label>
          <input
            id="timer-end"
            type="datetime-local"
            value={endInput}
            onChange={(e) => setEndInput(e.target.value)}
            className="h-8 rounded-lg bg-card px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button type="button" onClick={saveFix} className="rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">
            Save
          </button>
          <button type="button" onClick={() => setFixing(false)} className="rounded-lg px-2 py-1 text-xs text-muted-foreground">
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

/** Time entries for one task, refetched whenever time changes anywhere. */
function useTaskEntries(taskId: string) {
  const { timeVersion } = useStore();
  const supabase = useMemo(() => createClient(), []);
  const [entries, setEntries] = useState<TimeEntry[] | null>(null);
  useEffect(() => {
    let alive = true;
    supabase
      .from("time_entries")
      .select(TIME_COLUMNS)
      .eq("task_id", taskId)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .then(({ data }) => alive && setEntries((data ?? []) as TimeEntry[]));
    return () => {
      alive = false;
    };
  }, [supabase, taskId, timeVersion]);
  return entries;
}

/** ⏱ TIME section in the task panel: timer, add time by hand, every entry editable. */
export function TimeSection({ task, titleClass }: { task: Task; titleClass: string }) {
  const { today, addTimeEntry, running } = useStore();
  const entries = useTaskEntries(task.id);
  const [adding, setAdding] = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const parsed = parseTime(amount);
  const total = (entries ?? []).filter((e) => !e.running).reduce((s, e) => s + e.minutes, 0);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!parsed) return toast.error('Try "45m", "1h30" or "10:00-11:15".');
    await addTimeEntry({
      task,
      date,
      minutes: parsed.minutes,
      ...(parsed.start && parsed.end ? rangeIso(date, parsed.start, parsed.end) : {}),
      note,
    });
    setAmount("");
    setNote("");
    setAdding(false);
  }

  return (
    <section aria-labelledby="time-h" className="flex flex-col gap-2.5">
      <h2 id="time-h" className={titleClass}>
        ⏱ TIME{total > 0 && <span className="font-normal normal-case"> · {friendly(total)} logged</span>}
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <TimerButton task={task} />
        {!adding && (
          <button
            type="button"
            onClick={() => {
              setDate(today);
              setAdding(true);
            }}
            className="h-9 rounded-xl px-3.5 text-sm font-semibold text-secondary-foreground shadow-[inset_0_0_0_1px_var(--input)] hover:bg-accent"
          >
            ＋ Add time
          </button>
        )}
        {running && running.task_id !== task.id && (
          <span className="text-xs text-muted-foreground">Starting here stops “{running.task_title}”.</span>
        )}
      </div>

      {adding && (
        <form onSubmit={add} className="flex flex-col gap-2 rounded-2xl bg-accent p-3">
          <div className="flex flex-wrap gap-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
              How long
              <input
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="45m · 1h30 · 10:00-11:15"
                className="h-9 w-48 rounded-xl bg-card px-3 text-sm font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
              Date
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-9 rounded-xl bg-card px-2.5 text-sm font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
          </div>
          <label className="sr-only" htmlFor="time-note">
            Note
          </label>
          <input
            id="time-note"
            dir="auto"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note (optional)"
            className="h-9 rounded-xl bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex items-center gap-2">
            <button type="submit" disabled={!parsed} className="h-9 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              Add {parsed ? friendly(parsed.minutes) : "time"}
            </button>
            <button type="button" onClick={() => setAdding(false)} className="h-9 rounded-xl px-3 text-sm text-muted-foreground hover:bg-card">
              Cancel
            </button>
          </div>
        </form>
      )}

      {entries?.map((e) => (
        <EntryRow key={e.id} entry={e} />
      ))}
    </section>
  );
}

/** One time entry: a calm line that opens into an editor. Used in the panel and on the timesheet. */
export function EntryRow({ entry, showTask = false }: { entry: TimeEntry; showTask?: boolean }) {
  const { today, updateTimeEntry, deleteTimeEntry, folderLabel, personById } = useStore();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(entry.entry_date);
  const [amount, setAmount] = useState(friendly(entry.minutes));
  const [note, setNote] = useState(entry.note ?? "");
  const now = useNow(entry.running);
  const parsed = parseTime(amount);
  const who = entry.person_id ? personById.get(entry.person_id) : undefined;

  function open() {
    setDate(entry.entry_date);
    setAmount(friendly(entry.minutes));
    setNote(entry.note ?? "");
    setEditing(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!parsed) return toast.error('Try "45m", "1h30" or "10:00-11:15".');
    const patch: Parameters<typeof updateTimeEntry>[1] = { entry_date: date, minutes: parsed.minutes, note: note.trim() || null };
    if (parsed.start && parsed.end) {
      const r = rangeIso(date, parsed.start, parsed.end);
      patch.started_at = r.startedAt;
      patch.ended_at = r.endedAt;
    } else if (parsed.minutes !== entry.minutes || date !== entry.entry_date) {
      patch.started_at = null;
      patch.ended_at = null;
    }
    setEditing(false);
    await updateTimeEntry(entry.id, patch);
  }

  if (editing && !entry.running) {
    return (
      <form onSubmit={save} className="flex flex-col gap-2 rounded-xl bg-accent p-3">
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor={`d-${entry.id}`}>
            Date
          </label>
          <input
            id={`d-${entry.id}`}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-9 rounded-xl bg-card px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <label className="sr-only" htmlFor={`a-${entry.id}`}>
            How long
          </label>
          <input
            id={`a-${entry.id}`}
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-9 w-32 rounded-xl bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <label className="sr-only" htmlFor={`n-${entry.id}`}>
          Note
        </label>
        <input
          id={`n-${entry.id}`}
          dir="auto"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note (optional)"
          className="h-9 rounded-xl bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div className="flex items-center gap-2">
          <button type="submit" disabled={!parsed} className="h-8 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            Save
          </button>
          <button type="button" onClick={() => setEditing(false)} className="h-8 rounded-lg px-2.5 text-xs text-muted-foreground hover:bg-card">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => window.confirm("Delete this time entry?") && deleteTimeEntry(entry.id)}
            className="ml-auto h-8 rounded-lg px-2.5 text-xs font-semibold text-destructive hover:bg-card"
          >
            Delete
          </button>
        </div>
      </form>
    );
  }

  const range = entry.started_at && entry.ended_at ? `${timeOfDay(entry.started_at)}–${timeOfDay(entry.ended_at)}` : null;
  return (
    <div className="flex items-start gap-2.5 rounded-xl bg-accent px-3 py-2.5 text-sm">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-semibold tabular-nums">
            {entry.running && entry.started_at ? `⏱ ${clock(entry.started_at, now)}` : friendly(entry.minutes)}
          </span>
          <span className="text-xs text-muted-foreground">
            {formatShortDate(entry.entry_date, today)}
            {range && ` · ${range}`}
            {who && who.type !== "me" && ` · ${who.name}`}
          </span>
        </div>
        {showTask && (
          <span dir="auto" className="truncate text-[13px]">
            {entry.task_title}
            {entry.project_id && <span className="text-muted-foreground"> · {folderLabel(entry.project_id)}</span>}
          </span>
        )}
        {entry.note && (
          <span dir="auto" className="text-[13px] text-secondary-foreground">
            {entry.note}
          </span>
        )}
      </div>
      <button
        type="button"
        aria-pressed={entry.billable}
        title={entry.billable ? "Billable (click to change)" : "Not billable (click to change)"}
        onClick={() => updateTimeEntry(entry.id, { billable: !entry.billable })}
        className={cn(
          "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
          entry.billable ? "bg-[#dff3e4] text-[#1f6b37]" : "bg-card text-muted-foreground",
        )}
      >
        {entry.billable ? "💵 Billable" : "Not billable"}
      </button>
      {!entry.running && (
        <button type="button" onClick={open} aria-label="Edit time entry" className="shrink-0 rounded-md px-1.5 text-xs text-muted-foreground hover:bg-card">
          ✏️
        </button>
      )}
    </div>
  );
}

/** Tiny ⏱ shown on a task's card/row while its timer runs. */
export function RunningDot({ taskId }: { taskId: string }) {
  const { running } = useStore();
  if (running?.task_id !== taskId) return null;
  return (
    <span className="ml-1.5 inline-block animate-pulse text-xs" title="Timer running" aria-label="Timer running">
      ⏱
    </span>
  );
}
