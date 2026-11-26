"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { BUCKET_STYLE } from "@/lib/buckets";
import { COLOR_HEX } from "@/lib/colors";
import { cn } from "@/lib/utils";
import { TaskRow } from "./task-row";

/** Search all open tasks, optionally by tag. Results stay grouped by bucket — never mixed. */
export function SearchView() {
  const { tasks, domains, domainOfTask, personById, tags, taskTags, tagsOfTask } = useStore();
  const [q, setQ] = useState("");
  const [tagId, setTagId] = useState<string | null>(null);
  const query = q.trim().toLowerCase().replace(/^#/, "");

  const usedTagIds = new Set(taskTags.map((tt) => tt.tag_id));
  const usedTags = tags.filter((t) => usedTagIds.has(t.id));
  const activeTag = tagId && usedTagIds.has(tagId) ? tagId : null;
  const tagged = activeTag ? new Set(taskTags.filter((tt) => tt.tag_id === activeTag).map((tt) => tt.task_id)) : null;

  const searching = !!query || !!tagged;
  const matches = searching
    ? tasks.filter((t) => {
        if (t.status === "done") return false;
        if (tagged && !tagged.has(t.id)) return false;
        if (!query) return true;
        const who = [t.assignee_id, t.waiting_on_id].map((id) => (id ? (personById.get(id)?.name ?? "") : "")).join(" ");
        const tagNames = tagsOfTask(t.id)
          .map((x) => x.name)
          .join(" ");
        return `${t.title} ${t.brief ?? ""} ${who} ${tagNames}`.toLowerCase().includes(query);
      })
    : [];

  return (
    <main className="flex max-w-3xl flex-col gap-5 px-4 pt-6 pb-10 md:px-8 md:pt-9 md:pl-4">
      <h1 className="text-2xl font-bold tracking-tight">🔎 Search</h1>
      <label htmlFor="search" className="sr-only">
        Search tasks
      </label>
      <input
        id="search"
        dir="auto"
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search tasks, briefs, people, #tags…"
        className="h-12 rounded-2xl bg-card px-4 text-[15px] shadow-[0_1px_2px_rgba(35,33,43,.05)] outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />

      {usedTags.length > 0 && (
        <div role="group" aria-label="Filter by tag" className="flex flex-wrap items-center gap-1.5">
          {usedTags.map((t) => {
            const on = activeTag === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => setTagId(on ? null : t.id)}
                style={on ? { backgroundColor: COLOR_HEX[t.color], color: "white" } : undefined}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
                  !on && "bg-card text-secondary-foreground shadow-[inset_0_0_0_1px_var(--input)] hover:bg-accent",
                )}
              >
                {!on && <span className="size-2 rounded-full" style={{ backgroundColor: COLOR_HEX[t.color] }} aria-hidden="true" />}#{t.name}
              </button>
            );
          })}
        </div>
      )}

      {searching && matches.length === 0 && <p className="text-sm text-muted-foreground">Nothing found.</p>}
      {domains.map((d) => {
        const list = matches.filter((t) => domainOfTask(t)?.id === d.id);
        if (!list.length) return null;
        return (
          <section key={d.id} className="overflow-hidden rounded-[20px] bg-card shadow-[0_1px_2px_rgba(35,33,43,.05)]">
            <h2 className={cn("px-4 py-3 text-sm font-bold", BUCKET_STYLE[d.slug].tint, BUCKET_STYLE[d.slug].ink)}>
              {d.emoji} {d.name} · {list.length}
            </h2>
            <div className="p-2">
              {list.map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
            </div>
          </section>
        );
      })}
    </main>
  );
}
