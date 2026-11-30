"use client";

import { useState } from "react";
import Link from "next/link";
import { ConnectSection } from "./connect-section";
import { ColorDots } from "./task-bits";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/lib/store";
import { TAG_COLORS } from "@/lib/colors";
import type { Tag } from "@/lib/types";

const card = "flex flex-col gap-3 rounded-[20px] bg-card p-5 shadow-[0_1px_2px_rgba(35,33,43,.05)]";

export function SettingsView() {
  const { workspace, updateWorkspace, tags, isOwner } = useStore();
  const [sendFrom, setSendFrom] = useState(workspace.send_from_email ?? "");
  const [checklist, setChecklist] = useState(workspace.client_checklist.join("\n"));

  async function signOut() {
    await createClient().auth.signOut();
    window.location.replace("/login");
  }

  function saveChecklist() {
    const steps = checklist
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (steps.join("\n") !== workspace.client_checklist.join("\n")) void updateWorkspace({ client_checklist: steps });
    setChecklist(steps.join("\n"));
  }

  return (
    <main className="flex max-w-2xl flex-col gap-6 px-4 pt-6 pb-10 md:px-8 md:pt-9 md:pl-4">
      <h1 className="text-2xl font-bold tracking-tight">⚙️ Settings</h1>

      {/* On the phone the bottom bar is full: these pages live here. */}
      <nav aria-label="More pages" className="grid grid-cols-2 gap-2 md:hidden">
        <Link href="/review" className="rounded-[20px] bg-card p-4 text-sm font-semibold shadow-[0_1px_2px_rgba(35,33,43,.05)]">
          🔍 Review
        </Link>
        <Link href="/timesheet" className="rounded-[20px] bg-card p-4 text-sm font-semibold shadow-[0_1px_2px_rgba(35,33,43,.05)]">
          ⏱ Timesheet
        </Link>
        <Link href="/search" className="rounded-[20px] bg-card p-4 text-sm font-semibold shadow-[0_1px_2px_rgba(35,33,43,.05)]">
          🔎 Search
        </Link>
        <Link href="/people" className="rounded-[20px] bg-card p-4 text-sm font-semibold shadow-[0_1px_2px_rgba(35,33,43,.05)]">
          👥 People
        </Link>
      </nav>

      {!isOwner && (
        <section className={card}>
          <h2 className="text-sm font-bold">👋 You&apos;re on Neta&apos;s team</h2>
          <p className="text-[13px] text-muted-foreground">
            You see the folders Neta shared with you, tasks assigned to you, and tasks you created. Give a task to Neta and it lands in
            her Inbox.
          </p>
        </section>
      )}

      {isOwner && (
        <>
      <section className={card}>
        <label htmlFor="send-from" className="text-sm font-bold">
          📧 Send briefs from
        </label>
        <p className="text-[13px] text-muted-foreground">
          The 📧 Email button opens Gmail signed in as this address (it must be a Google account you&apos;re signed in to).
        </p>
        <input
          id="send-from"
          type="email"
          value={sendFrom}
          placeholder="contact@netahalevy.com"
          onChange={(e) => setSendFrom(e.target.value)}
          onBlur={() => sendFrom !== (workspace.send_from_email ?? "") && updateWorkspace({ send_from_email: sendFrom.trim() || null })}
          className="h-10 rounded-xl bg-accent px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </section>

      <section className={card}>
        <label htmlFor="client-checklist" className="text-sm font-bold">
          🤝 New client starter checklist
        </label>
        <p className="text-[13px] text-muted-foreground">
          One step per line. Each new client folder starts with these as tasks: the first one in This week, the rest in Someday.
        </p>
        <textarea
          id="client-checklist"
          dir="auto"
          rows={5}
          value={checklist}
          onChange={(e) => setChecklist(e.target.value)}
          onBlur={saveChecklist}
          className="w-full resize-y rounded-xl bg-accent p-3 text-sm leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div className="flex items-center gap-3 rounded-xl border border-dashed px-3.5 py-3 opacity-70">
          <span aria-hidden="true">📁</span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13px] font-semibold">Google Drive folder for new clients</span>
            <span className="text-xs text-muted-foreground">Coming later: will also create a matching Drive folder.</span>
          </div>
          <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">Off</span>
        </div>
      </section>

      <section className={card}>
        <h2 className="text-sm font-bold">🏷️ Tags</h2>
        {tags.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">No tags yet. Add one from any task&apos;s panel (＋ Tag).</p>
        ) : (
          <div className="flex flex-col gap-2">
            {tags.map((t) => (
              <TagEditor key={t.id} tag={t} />
            ))}
          </div>
        )}
      </section>

      <ConnectSection />

      <section className="flex flex-col gap-2 rounded-[20px] bg-card p-5 shadow-[0_1px_2px_rgba(35,33,43,.05)]">
        <h2 className="text-sm font-bold">📥 Import</h2>
        <p className="text-[13px] text-muted-foreground">Bring in tasks from your Who-Not-How workbook (preview first).</p>
        <Link href="/import" className="self-start rounded-xl bg-secondary px-4 py-2 text-[13px] font-semibold">
          Open import
        </Link>
      </section>
        </>
      )}

      <button type="button" onClick={signOut} className="self-start rounded-xl px-4 py-2.5 text-sm font-semibold text-muted-foreground hover:bg-card">
        Sign out
      </button>
    </main>
  );
}

function TagEditor({ tag }: { tag: Tag }) {
  const { updateTag, deleteTag, taskTags } = useStore();
  const [name, setName] = useState(tag.name);
  const uses = taskTags.filter((tt) => tt.tag_id === tag.id).length;

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-accent px-3 py-2.5 sm:flex-row sm:items-center">
      <label htmlFor={`tag-${tag.id}`} className="sr-only">
        Tag name
      </label>
      <input
        id={`tag-${tag.id}`}
        dir="auto"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => (name.trim() && name !== tag.name ? updateTag(tag.id, { name: name.trim() }) : setName(tag.name))}
        className="h-8 min-w-0 flex-1 rounded-lg bg-transparent px-1 text-sm font-semibold outline-none focus-visible:bg-card"
      />
      <span className="text-xs text-muted-foreground">{uses} open</span>
      <ColorDots value={tag.color} onChange={(c) => c && updateTag(tag.id, { color: c })} colors={TAG_COLORS} allowNone={false} label="Tag colour" />
      <button
        type="button"
        aria-label={`Delete tag ${tag.name}`}
        onClick={() => window.confirm(`Delete #${tag.name}? It's removed from all tasks (the tasks stay).`) && deleteTag(tag.id)}
        className="self-start rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:text-destructive sm:self-auto"
      >
        ✕
      </button>
    </div>
  );
}
