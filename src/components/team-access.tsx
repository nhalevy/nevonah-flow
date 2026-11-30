"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { BUCKET_STYLE } from "@/lib/buckets";
import { orderedFolders } from "@/lib/folders";
import { cn } from "@/lib/utils";
import type { Person } from "@/lib/types";

const input =
  "h-9 rounded-[10px] bg-accent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Owner only: invite a person to the app and choose which folders they can see. Personal is never offered. */
export function TeamAccess({ person }: { person: Person }) {
  const { sharesOf, inviteMember, setShares, removeAccess, startPreview } = useStore();
  const router = useRouter();
  const [inviting, setInviting] = useState(false);
  const [email, setEmail] = useState(person.email ?? "");
  const [picked, setPicked] = useState<string[]>([]);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const joined = !!person.user_id;
  const invited = !!person.invited_at && !joined;
  const shared = sharesOf(person.id);

  if (!joined && !invited) {
    if (!inviting) {
      return (
        <button
          type="button"
          onClick={() => setInviting(true)}
          className="self-start rounded-xl bg-secondary px-3.5 py-2 text-[13px] font-semibold hover:bg-accent"
        >
          ✉️ Invite to app
        </button>
      );
    }
    const validEmail = /^\S+@\S+\.\S+$/.test(email.trim());
    return (
      <div className="flex flex-col gap-3 rounded-2xl bg-accent/50 p-3">
        <p className="text-[13px] font-semibold">✉️ Invite {person.name} to NEVONAH FLOW</p>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          The email they&apos;ll sign in with
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className={cn(input, "bg-card text-foreground")}
          />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">Folders they can see</span>
          <FolderPicker value={picked} onChange={setPicked} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!validEmail}
            onClick={async () => {
              await inviteMember(person.id, email, picked);
              setInviting(false);
            }}
            className="rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-primary-foreground disabled:opacity-50"
          >
            Invite
          </button>
          <button type="button" onClick={() => setInviting(false)} className="rounded-xl px-3 py-2 text-[13px] text-muted-foreground hover:bg-accent">
            Cancel
          </button>
          {picked.length === 0 && <span className="text-xs text-muted-foreground">No folders yet → they&apos;ll only see tasks you assign them.</span>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-accent/50 p-3">
      <p className="text-[13px] font-semibold">
        {joined ? "✅ Has access to the app" : "✉️ Invited · waiting for their first sign-in"}
        {person.email && <span className="font-normal text-muted-foreground"> · {person.email}</span>}
      </p>
      {invited && (
        <p className="text-xs text-muted-foreground">
          Tell them to open nevonah-flow.vercel.app and sign in with this email. They&apos;ll join your space automatically.
        </p>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-muted-foreground">Folders they can see (changes save right away)</span>
        <FolderPicker value={shared} onChange={(ids) => setShares(person.id, ids)} />
      </div>
      <button
        type="button"
        onClick={() => {
          startPreview(person.id);
          router.push("/");
        }}
        className="self-start rounded-xl bg-ai-tint px-3.5 py-2 text-[13px] font-semibold text-ai-ink"
      >
        👀 See as {person.name.trim().split(/\s+/)[0]}
      </button>
      <p className="text-xs text-muted-foreground">🔒 Personal is never shared. They also see tasks you assign them, and tasks they create.</p>
      {confirmRemove ? (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span>Remove {person.name}&apos;s access? Their tasks and time stay with you.</span>
          <button
            type="button"
            onClick={() => {
              setConfirmRemove(false);
              void removeAccess(person.id);
            }}
            className="rounded-xl bg-destructive px-3 py-1.5 font-semibold text-white"
          >
            Remove
          </button>
          <button type="button" onClick={() => setConfirmRemove(false)} className="rounded-xl px-3 py-1.5 text-muted-foreground hover:bg-accent">
            Keep
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmRemove(true)} className="self-start text-xs text-muted-foreground underline-offset-4 hover:underline">
          {joined ? "Remove access" : "Cancel invite"}
        </button>
      )}
    </div>
  );
}

/** Folder chips per bucket (never Personal). Picking a parent folder includes its sub-folders. */
function FolderPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { domains, projects } = useStore();
  return (
    <div className="flex flex-col gap-2">
      {domains
        .filter((d) => d.slug !== "personal")
        .map((d) => {
          const folders = orderedFolders(projects, d.id);
          if (!folders.length) return null;
          return (
            <div key={d.id} role="group" aria-label={d.name} className="flex flex-wrap items-center gap-1.5">
              <span className={cn("mr-1 text-xs font-bold", BUCKET_STYLE[d.slug].ink)}>
                {d.emoji} {d.name}
              </span>
              {folders.map(({ folder, depth }) => {
                const viaParent = depth === 1 && !!folder.parent_id && value.includes(folder.parent_id);
                const on = value.includes(folder.id) || viaParent;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    aria-pressed={on}
                    disabled={viaParent}
                    title={viaParent ? "Included with its parent folder" : undefined}
                    onClick={() => {
                      if (on) return onChange(value.filter((x) => x !== folder.id));
                      // picking a parent covers its sub-folders, so drop their separate shares
                      const kids = depth === 0 ? projects.filter((p) => p.parent_id === folder.id).map((p) => p.id) : [];
                      onChange([...value.filter((x) => !kids.includes(x)), folder.id]);
                    }}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-semibold",
                      depth === 1 && "text-[11px]",
                      on
                        ? cn(BUCKET_STYLE[d.slug].tint, BUCKET_STYLE[d.slug].ink)
                        : "bg-card text-muted-foreground shadow-[inset_0_0_0_1px_var(--input)] hover:text-foreground",
                      viaParent && "opacity-70",
                    )}
                  >
                    {depth === 1 && "↳ "}
                    {folder.emoji} {folder.name}
                    {on && " ✓"}
                  </button>
                );
              })}
            </div>
          );
        })}
    </div>
  );
}
