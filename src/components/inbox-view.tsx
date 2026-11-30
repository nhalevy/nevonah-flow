"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { BUCKET_STYLE } from "@/lib/buckets";
import { formatShortDate } from "@/lib/dates";
import { folderOptionLabel, orderedFolders } from "@/lib/folders";
import { cn } from "@/lib/utils";
import { WINDOW_LABEL, type Task, type WorkWindow } from "@/lib/types";

const card = "flex flex-col gap-3 rounded-[20px] bg-card p-4 shadow-[0_1px_2px_rgba(35,33,43,.05)]";
const WINDOWS: WorkWindow[] = ["today", "tomorrow", "this_week", "next_week", "someday"];

function fromIcon(from: string | null) {
  return from?.toLowerCase() === "claude" ? "🤖" : "👤";
}

/** The day a timestamp falls on, in the workspace's time zone (YYYY-MM-DD). */
function localDay(ts: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
}

/** Tasks others created for Neta. Nothing joins her list until she accepts it. Grouped by bucket, never mixed. */
export function InboxView() {
  const { inbox, sentBack, domains, domainOfTask, isOwner } = useStore();
  if (!isOwner) return <MemberInbox />;

  return (
    <main className="flex max-w-3xl flex-col gap-6 px-4 pt-6 pb-10 md:px-8 md:pt-9 md:pl-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">📥 Inbox</h1>
        <p className="text-sm text-muted-foreground">Things others added for you. Nothing joins your list until you accept it.</p>
      </header>

      {inbox.length === 0 ? (
        <div className={cn(card, "items-center py-10 text-center")}>
          <span className="text-4xl" aria-hidden="true">
            🌿
          </span>
          <p className="text-[15px] font-semibold">Inbox is empty</p>
          <p className="text-sm text-muted-foreground">Nothing waiting for you.</p>
        </div>
      ) : (
        domains.map((d) => {
          const list = inbox.filter((t) => domainOfTask(t)?.id === d.id);
          if (!list.length) return null;
          return (
            <section key={d.id} className="flex flex-col gap-2.5" aria-label={d.name}>
              <h2 className={cn("self-start rounded-full px-3 py-1 text-xs font-bold", BUCKET_STYLE[d.slug].tint, BUCKET_STYLE[d.slug].ink)}>
                {d.emoji} {d.name} · {list.length}
              </h2>
              {list.map((t) => (
                <InboxCard key={t.id} task={t} />
              ))}
            </section>
          );
        })
      )}

      {sentBack.length > 0 && (
        <details className="group rounded-[20px] bg-card/60 p-4">
          <summary className="cursor-pointer list-none text-sm font-semibold text-secondary-foreground">
            <span className="mr-1.5 inline-block transition-transform group-open:rotate-90" aria-hidden="true">
              ›
            </span>
            ↩️ Sent back · {sentBack.length}
          </summary>
          <div className="mt-3 flex flex-col gap-2">
            {sentBack.map((t) => (
              <SentBackRow key={t.id} task={t} />
            ))}
          </div>
        </details>
      )}
    </main>
  );
}

function FromLine({ task }: { task: Task }) {
  const { today, workspace, folderLabel } = useStore();
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span>
        {fromIcon(task.inbox_from)} from {task.inbox_from ?? "someone"}
      </span>
      <span aria-hidden="true">·</span>
      <span>{formatShortDate(localDay(task.created_at, workspace.timezone), today)}</span>
      <span aria-hidden="true">·</span>
      <span>📁 {folderLabel(task.project_id)}</span>
      {task.due_date && (
        <>
          <span aria-hidden="true">·</span>
          <span>Due {formatShortDate(task.due_date, today)}</span>
        </>
      )}
    </p>
  );
}

function InboxCard({ task }: { task: Task }) {
  const { domains, projects, projectById, acceptInbox, sendBack, deleteTask } = useStore();
  const [mode, setMode] = useState<"idle" | "accept" | "send">("idle");
  const [projectId, setProjectId] = useState(task.project_id);
  const [win, setWin] = useState<WorkWindow>(task.work_window);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const longBrief = (task.brief?.length ?? 0) > 180;
  const folderOk = !!projectById.get(projectId) && !projectById.get(projectId)?.archived_at;

  return (
    <article className={card}>
      <div className="flex flex-col gap-1.5">
        <h3 dir="auto" className="text-[15px] font-semibold">
          {task.title}
        </h3>
        <FromLine task={task} />
      </div>

      {task.sent_back_note && (
        <p className="rounded-xl bg-accent px-3 py-2 text-[13px]">
          <span className="font-semibold">Revised after your note:</span> <span dir="auto">{task.sent_back_note}</span>
        </p>
      )}

      {task.brief && (
        <div className="text-[13px] leading-relaxed text-secondary-foreground">
          <p dir="auto" className={cn("whitespace-pre-wrap", !open && longBrief && "line-clamp-3")}>
            {task.brief}
          </p>
          {longBrief && (
            <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
              {open ? "Show less" : "Show more"}
            </button>
          )}
        </div>
      )}

      {mode === "idle" && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setMode("accept")} className="h-9 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
            ✅ Accept
          </button>
          <button
            type="button"
            onClick={() => setMode("send")}
            className="h-9 rounded-xl px-3.5 text-sm font-semibold text-secondary-foreground shadow-[inset_0_0_0_1px_var(--input)] hover:bg-accent"
          >
            ↩️ Send back
          </button>
          <button
            type="button"
            aria-label={`Delete ${task.title}`}
            onClick={() => window.confirm(`Delete "${task.title}"?`) && deleteTask(task.id)}
            className="ml-auto h-9 rounded-xl px-3 text-sm text-muted-foreground hover:bg-accent hover:text-destructive"
          >
            🗑
          </button>
        </div>
      )}

      {mode === "accept" && (
        <div className="flex flex-col gap-3 rounded-2xl bg-accent p-3">
          <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted-foreground">
            Folder
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="h-9 rounded-xl bg-card px-2.5 text-sm font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {domains.map((d) => (
                <optgroup key={d.id} label={`${d.emoji} ${d.name}`}>
                  {orderedFolders(projects, d.id).map(({ folder, depth }) => (
                    <option key={folder.id} value={folder.id}>
                      {folderOptionLabel(folder, depth)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-muted-foreground">When will you work on it?</span>
            <div role="radiogroup" aria-label="Work window" className="flex flex-wrap gap-1.5">
              {WINDOWS.map((w) => (
                <button
                  key={w}
                  type="button"
                  role="radio"
                  aria-checked={win === w}
                  onClick={() => setWin(w)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-xs font-semibold",
                    win === w ? "bg-primary text-primary-foreground" : "bg-card text-secondary-foreground hover:bg-card/70",
                  )}
                >
                  {WINDOW_LABEL[w]}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!folderOk}
              onClick={() => acceptInbox(task.id, { projectId, workWindow: win })}
              className="h-9 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              Add to my list
            </button>
            <button type="button" onClick={() => setMode("idle")} className="h-9 rounded-xl px-3 text-sm text-muted-foreground hover:bg-card">
              Cancel
            </button>
          </div>
        </div>
      )}

      {mode === "send" && (
        <form
          className="flex flex-col gap-2 rounded-2xl bg-accent p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void sendBack(task.id, note);
          }}
        >
          <label htmlFor={`note-${task.id}`} className="text-xs font-semibold text-muted-foreground">
            A short note for {task.inbox_from ?? "them"}
          </label>
          <textarea
            id={`note-${task.id}`}
            dir="auto"
            autoFocus
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Not now, or: please split this into two tasks"
            className="w-full resize-y rounded-xl bg-card p-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex items-center gap-2">
            <button type="submit" className="h-9 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
              ↩️ Send back
            </button>
            <button type="button" onClick={() => setMode("idle")} className="h-9 rounded-xl px-3 text-sm text-muted-foreground hover:bg-card">
              Cancel
            </button>
          </div>
        </form>
      )}
    </article>
  );
}

function SentBackRow({ task }: { task: Task }) {
  const { returnToInbox, deleteTask } = useStore();
  return (
    <div className="flex flex-col gap-1.5 rounded-xl bg-card px-3.5 py-3 sm:flex-row sm:items-start sm:gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span dir="auto" className="text-sm font-semibold">
          {task.title}
        </span>
        <FromLine task={task} />
        {task.sent_back_note && (
          <span dir="auto" className="text-[13px] text-secondary-foreground">
            💬 {task.sent_back_note}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button type="button" onClick={() => returnToInbox(task.id)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-secondary-foreground hover:bg-accent">
          Bring back
        </button>
        <button
          type="button"
          aria-label={`Delete ${task.title}`}
          onClick={() => window.confirm(`Delete "${task.title}"?`) && deleteTask(task.id)}
          className="rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-destructive"
        >
          🗑
        </button>
      </div>
    </div>
  );
}

/** A team member's Inbox: what they gave Neta (waiting for her), and what she sent back to them. */
function MemberInbox() {
  const { inbox, sentBack, me } = useStore();
  const mine = (t: Task) => !!me?.user_id && t.created_by === me.user_id;
  const waiting = inbox.filter(mine);
  const back = sentBack.filter(mine);

  return (
    <main className="flex max-w-3xl flex-col gap-6 px-4 pt-6 pb-10 md:px-8 md:pt-9 md:pl-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">📥 Inbox</h1>
        <p className="text-sm text-muted-foreground">Tasks you gave Neta wait here until she accepts them.</p>
      </header>

      {back.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Sent back to you">
          <h2 className="text-sm font-bold">↩️ Sent back to you · {back.length}</h2>
          {back.map((t) => (
            <SentBackRow key={t.id} task={t} />
          ))}
        </section>
      )}

      <section className="flex flex-col gap-2" aria-label="Waiting for Neta">
        <h2 className="text-sm font-bold">⏳ Waiting for Neta · {waiting.length}</h2>
        {waiting.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing waiting. 🌿</p>
        ) : (
          waiting.map((t) => (
            <div key={t.id} className="flex flex-col gap-1 rounded-xl bg-card px-3.5 py-3">
              <span dir="auto" className="text-sm font-semibold">
                {t.title}
              </span>
              <FromLine task={t} />
            </div>
          ))
        )}
      </section>
    </main>
  );
}
