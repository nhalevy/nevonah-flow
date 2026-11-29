"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/lib/store";
import { BUCKET_STYLE } from "@/lib/buckets";
import { addDays, addMonths, weekStart } from "@/lib/dates";
import { folderOptionLabel, orderedFolders } from "@/lib/folders";
import { decimalHours, friendly, hm } from "@/lib/time";
import { cn } from "@/lib/utils";
import { TIME_COLUMNS, type TimeEntry } from "@/lib/types";
import { EntryRow } from "./time-bits";

type Preset = "this_week" | "last_week" | "this_month" | "last_month" | "custom";
const PRESETS: { id: Preset; label: string }[] = [
  { id: "this_week", label: "This week" },
  { id: "last_week", label: "Last week" },
  { id: "this_month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "custom", label: "Custom" },
];

function rangeFor(preset: Preset, today: string): [string, string] {
  const monthStart = `${today.slice(0, 8)}01`;
  switch (preset) {
    case "this_week":
      return [weekStart(today), addDays(weekStart(today), 6)];
    case "last_week":
      return [addDays(weekStart(today), -7), addDays(weekStart(today), -1)];
    case "last_month":
      return [addMonths(monthStart, -1), addDays(monthStart, -1)];
    default:
      return [monthStart, addDays(addMonths(monthStart, 1), -1)];
  }
}

const select =
  "h-9 rounded-xl bg-card px-2.5 text-[13px] font-semibold shadow-[inset_0_0_0_1px_var(--input)] outline-none focus-visible:ring-2 focus-visible:ring-ring";

function csvCell(v: string) {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Hours by date range, person, bucket, folder and billable. Buckets stay in separate groups. */
export function TimesheetView() {
  const { today, domains, projects, projectById, domainById, people, personById, timeVersion } = useStore();
  const supabase = useMemo(() => createClient(), []);

  const [preset, setPreset] = useState<Preset>("this_month");
  const [custom, setCustom] = useState<[string, string]>(() => rangeFor("this_month", today));
  const [personId, setPersonId] = useState("");
  const [domainId, setDomainId] = useState("");
  const [folderId, setFolderId] = useState("");
  const [billable, setBillable] = useState<"" | "yes" | "no">("");
  const [entries, setEntries] = useState<TimeEntry[] | null>(null);

  const [from, to] = preset === "custom" ? custom : rangeFor(preset, today);

  useEffect(() => {
    let alive = true;
    supabase
      .from("time_entries")
      .select(TIME_COLUMNS)
      .gte("entry_date", from)
      .lte("entry_date", to)
      .order("entry_date")
      .order("created_at")
      .then(({ data }) => alive && setEntries((data ?? []) as TimeEntry[]));
    return () => {
      alive = false;
    };
  }, [supabase, from, to, timeVersion]);

  const domainOfEntry = (e: TimeEntry) => {
    const p = e.project_id ? projectById.get(e.project_id) : undefined;
    return p ? domainById.get(p.domain_id) : undefined;
  };
  // A folder filter on a parent folder (e.g. Clients) includes its client folders.
  const folderMatch = (e: TimeEntry) => {
    if (!folderId) return true;
    if (e.project_id === folderId) return true;
    return !!e.project_id && projectById.get(e.project_id)?.parent_id === folderId;
  };

  const shown = (entries ?? []).filter(
    (e) =>
      !e.running &&
      (!personId || e.person_id === personId) &&
      (!domainId || domainOfEntry(e)?.id === domainId) &&
      folderMatch(e) &&
      (!billable || e.billable === (billable === "yes")),
  );
  const running = (entries ?? []).filter((e) => e.running);

  const total = shown.reduce((s, e) => s + e.minutes, 0);
  const billableTotal = shown.filter((e) => e.billable).reduce((s, e) => s + e.minutes, 0);

  const groups = [
    ...domains.map((d) => ({ key: d.id, domain: d, list: shown.filter((e) => domainOfEntry(e)?.id === d.id) })),
    { key: "none", domain: undefined, list: shown.filter((e) => !domainOfEntry(e)) },
  ].filter((g) => g.list.length);

  const timePeople = people.filter((p) => p.type === "me" || p.type === "person");

  function exportCsv() {
    const header = ["Date", "Person", "Bucket", "Folder", "Task", "Duration (h:mm)", "Hours", "Billable", "Note"];
    const rows = groups.flatMap((g) =>
      g.list.map((e) => {
        const p = e.project_id ? projectById.get(e.project_id) : undefined;
        const parent = p?.parent_id ? projectById.get(p.parent_id) : undefined;
        return [
          e.entry_date,
          (e.person_id && personById.get(e.person_id)?.name) || "",
          g.domain?.name ?? "",
          p ? (parent ? `${parent.name} / ${p.name}` : p.name) : "",
          e.task_title,
          hm(e.minutes),
          decimalHours(e.minutes),
          e.billable ? "Yes" : "No",
          e.note ?? "",
        ];
      }),
    );
    // BOM so Excel reads Hebrew correctly; Google Sheets imports it as is.
    const csv = "﻿" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `timesheet_${from}_to_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const folderChoices = domainId ? orderedFolders(projects, domainId) : [];

  return (
    <main className="flex max-w-4xl flex-col gap-5 px-4 pt-6 pb-10 md:px-8 md:pt-9 md:pl-4">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight">⏱ Timesheet</h1>
        <button
          type="button"
          onClick={exportCsv}
          disabled={!shown.length}
          className="ml-auto h-9 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          ⬇ Export CSV
        </button>
      </header>

      <div className="flex flex-col gap-3">
        <div role="radiogroup" aria-label="Date range" className="flex flex-wrap gap-1.5">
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
            <label className="sr-only" htmlFor="ts-from">
              From
            </label>
            <input id="ts-from" type="date" value={custom[0]} onChange={(e) => setCustom([e.target.value, custom[1]])} className={select} />
            <span className="text-muted-foreground">to</span>
            <label className="sr-only" htmlFor="ts-to">
              To
            </label>
            <input id="ts-to" type="date" value={custom[1]} onChange={(e) => setCustom([custom[0], e.target.value])} className={select} />
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {timePeople.length > 1 && (
            <select aria-label="Person" value={personId} onChange={(e) => setPersonId(e.target.value)} className={select}>
              <option value="">👥 Everyone</option>
              {timePeople.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.type === "me" ? `${p.name} (me)` : p.name}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Bucket"
            value={domainId}
            onChange={(e) => {
              setDomainId(e.target.value);
              setFolderId("");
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
            <select aria-label="Folder or client" value={folderId} onChange={(e) => setFolderId(e.target.value)} className={select}>
              <option value="">All folders</option>
              {folderChoices.map(({ folder, depth }) => (
                <option key={folder.id} value={folder.id}>
                  {folderOptionLabel(folder, depth)}
                </option>
              ))}
            </select>
          )}
          <select aria-label="Billable" value={billable} onChange={(e) => setBillable(e.target.value as "" | "yes" | "no")} className={select}>
            <option value="">Billable + not billable</option>
            <option value="yes">💵 Billable only</option>
            <option value="no">Not billable only</option>
          </select>
        </div>
      </div>

      {running.length > 0 && (
        <p className="text-[13px] text-muted-foreground">⏱ A timer is running. It joins the timesheet when you stop it.</p>
      )}

      {entries === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center gap-1 rounded-[20px] bg-card px-4 py-10 text-center shadow-[0_1px_2px_rgba(35,33,43,.05)]">
          <span className="text-3xl" aria-hidden="true">
            🕊️
          </span>
          <p className="text-[15px] font-semibold">No time logged here</p>
          <p className="text-sm text-muted-foreground">Start a timer or add time from any task.</p>
        </div>
      ) : (
        groups.map(({ key, domain, list }) => {
          const sum = list.reduce((s, e) => s + e.minutes, 0);
          const bill = list.filter((e) => e.billable).reduce((s, e) => s + e.minutes, 0);
          return (
            <section key={key} className="overflow-hidden rounded-[20px] bg-card shadow-[0_1px_2px_rgba(35,33,43,.05)]">
              <h2
                className={cn(
                  "flex flex-wrap items-baseline gap-x-3 px-4 py-3 text-sm font-bold",
                  domain ? cn(BUCKET_STYLE[domain.slug].tint, BUCKET_STYLE[domain.slug].ink) : "bg-muted",
                )}
              >
                <span>{domain ? `${domain.emoji} ${domain.name}` : "📦 Folder removed"}</span>
                <span className="ml-auto font-semibold tabular-nums">{friendly(sum)}</span>
                {bill > 0 && <span className="text-xs font-semibold tabular-nums opacity-80">💵 {friendly(bill)}</span>}
              </h2>
              <div className="flex flex-col gap-1.5 p-2">
                {list.map((e) => (
                  <EntryRow key={e.id} entry={e} showTask />
                ))}
              </div>
            </section>
          );
        })
      )}

      {shown.length > 0 && (
        <div className="grid grid-cols-3 gap-2 rounded-[20px] bg-primary p-4 text-primary-foreground">
          <Total label="Total" minutes={total} />
          <Total label="💵 Billable" minutes={billableTotal} />
          <Total label="Not billable" minutes={total - billableTotal} />
        </div>
      )}
    </main>
  );
}

function Total({ label, minutes }: { label: string; minutes: number }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs opacity-75">{label}</span>
      <span className="text-xl font-bold tabular-nums">{hm(minutes)}</span>
      <span className="text-xs tabular-nums opacity-75">{decimalHours(minutes)} h</span>
    </div>
  );
}
