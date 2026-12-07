"use client";

import { useState } from "react";
import { CLIENT_CHECKLIST_ON, useStore } from "@/lib/store";
import { COLOR_HEX, TAG_COLORS, TASK_COLORS, tagStyle } from "@/lib/colors";
import { cn } from "@/lib/utils";
import type { Project, Tag, TagColor, Task, TaskColor } from "@/lib/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Small coloured tag pills (read-only). */
export function TagPills({ tags, className }: { tags: Tag[]; className?: string }) {
  if (!tags.length) return null;
  return (
    <span className={cn("flex flex-wrap gap-1", className)}>
      {tags.map((t) => (
        <span key={t.id} style={tagStyle(t.color)} className="rounded-full px-1.5 py-px text-[10.5px] font-semibold">
          #{t.name}
        </span>
      ))}
    </span>
  );
}

/** 8 colour dots + "none". */
export function ColorDots({
  value,
  onChange,
  colors = TASK_COLORS,
  allowNone = true,
  label = "Colour",
}: {
  value: string | null;
  onChange: (c: TaskColor | null) => void;
  colors?: readonly string[];
  allowNone?: boolean;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {allowNone && (
        <button
          type="button"
          role="radio"
          aria-checked={!value}
          aria-label="No colour"
          title="No colour"
          onClick={() => onChange(null)}
          className={cn(
            "relative size-6 rounded-full bg-card shadow-[inset_0_0_0_1.5px_var(--input)] after:absolute after:top-1/2 after:left-1 after:h-[1.5px] after:w-4 after:-rotate-45 after:bg-muted-foreground/60",
            !value && "ring-2 ring-foreground ring-offset-2 ring-offset-popover",
          )}
        />
      )}
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          title={c}
          onClick={() => onChange(c as TaskColor)}
          style={{ backgroundColor: COLOR_HEX[c as TagColor] }}
          className={cn("size-6 rounded-full", value === c && "ring-2 ring-foreground ring-offset-2 ring-offset-popover")}
        />
      ))}
    </div>
  );
}

/** Tags on a task: shows current ones (click ✕ to remove) and a "+ tag" picker. */
export function TaskTagsField({ task }: { task: Task }) {
  const { tags, tagsOfTask, setTaskTags, createTag } = useStore();
  const current = tagsOfTask(task.id);
  const currentIds = current.map((t) => t.id);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [newColor, setNewColor] = useState<TagColor>("blue");

  const query = q.trim().replace(/^#/, "").toLowerCase();
  const options = tags.filter((t) => !currentIds.includes(t.id) && (!query || t.name.toLowerCase().includes(query)));
  const exact = tags.some((t) => t.name.toLowerCase() === query);

  function toggle(id: string) {
    void setTaskTags(task.id, currentIds.includes(id) ? currentIds.filter((x) => x !== id) : [...currentIds, id]);
  }

  async function createAndAdd(e?: React.FormEvent) {
    e?.preventDefault();
    if (!query) return;
    const match = tags.find((t) => t.name.toLowerCase() === query);
    const tag = match ?? (await createTag(q, newColor));
    if (tag && !currentIds.includes(tag.id)) await setTaskTags(task.id, [...currentIds, tag.id]);
    setQ("");
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {current.map((t) => (
        <span key={t.id} style={tagStyle(t.color)} className="flex items-center gap-1 rounded-full py-1 pr-1 pl-2.5 text-xs font-semibold">
          #{t.name}
          <button
            type="button"
            aria-label={`Remove tag ${t.name}`}
            onClick={() => toggle(t.id)}
            className="flex size-4 items-center justify-center rounded-full text-[10px] hover:bg-foreground/10"
          >
            ✕
          </button>
        </span>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger className="rounded-full px-2.5 py-1 text-xs font-semibold text-secondary-foreground shadow-[inset_0_0_0_1px_var(--input)] hover:bg-accent">
          ＋ Tag
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64">
          <form onSubmit={createAndAdd} className="flex flex-col gap-2">
            <label htmlFor="tag-q" className="sr-only">
              Find or create a tag
            </label>
            <input
              id="tag-q"
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Find or create a tag…"
              className="h-9 rounded-lg bg-accent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <div className="flex max-h-48 flex-col overflow-y-auto">
              {options.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggle(t.id)}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent"
                >
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: COLOR_HEX[t.color] }} aria-hidden="true" />
                  {t.name}
                </button>
              ))}
              {!options.length && !query && <p className="px-2 py-1.5 text-xs text-muted-foreground">Type to create your first tag.</p>}
            </div>
            {query && !exact && (
              <div className="flex flex-col gap-2 border-t pt-2">
                <ColorDots
                  value={newColor}
                  onChange={(c) => setNewColor(c ?? "gray")}
                  colors={TAG_COLORS}
                  allowNone={false}
                  label="Tag colour"
                />
                <button type="submit" className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground">
                  Create “#{q.trim().replace(/^#/, "")}”
                </button>
              </div>
            )}
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** "+ New project" on a top-level folder ("+ New client" on the Clients folder): a small popover asking for the name. */
export function NewFolderButton({ parent, className, onCreated }: { parent: Project; className?: string; onCreated?: (id: string) => void }) {
  const { addFolder, clientHub, workspace, isOwner } = useStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  if (!isOwner || parent.parent_id) return null;
  const isClient = clientHub?.id === parent.id;
  const noun = isClient ? "client" : "project";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const folder = await addFolder(parent.id, name);
    setBusy(false);
    if (folder) {
      setName("");
      setOpen(false);
      onCreated?.(folder.id);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          "rounded-xl px-2.5 py-1.5 text-xs font-semibold text-secondary-foreground shadow-[inset_0_0_0_1px_var(--input)] hover:bg-card",
          className,
        )}
      >
        ＋ New {noun}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <form onSubmit={submit} className="flex flex-col gap-2.5">
          <label htmlFor="folder-name" className="text-sm font-bold">
            {isClient ? "🤝 New client" : `🗂️ New project in ${parent.name}`}
          </label>
          <input
            id="folder-name"
            dir="auto"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isClient ? "Client name" : "Project name"}
            className="h-9 rounded-lg bg-accent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {isClient && CLIENT_CHECKLIST_ON && workspace.client_checklist.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Starts with: {workspace.client_checklist.join(" · ")}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            Create {noun} folder
          </button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
