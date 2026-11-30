"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { BUCKET_STYLE } from "@/lib/buckets";
import { cn } from "@/lib/utils";
import { TimerPill } from "./time-bits";

function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-[30px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 14c3-6 6 2 9-4s5-2 7-4" />
          <path d="M4 19c3-6 6 2 9-4s5-2 7-4" opacity=".5" />
        </svg>
      </span>
      <span className="text-[15px] font-bold tracking-[0.06em]">NEVONAH FLOW</span>
    </span>
  );
}

function Badge({ n, className }: { n: number; className?: string }) {
  return (
    <span className={cn("min-w-5 rounded-full bg-[#e0607e] px-1.5 py-0.5 text-center text-[11px] leading-none font-bold text-white", className)}>
      {n}
      <span className="sr-only"> waiting</span>
    </span>
  );
}

function NavLink({
  href,
  active,
  children,
  count,
  badge,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
  count?: number;
  badge?: number;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-secondary-foreground transition-colors hover:bg-card/70",
        active && "bg-card font-semibold text-foreground shadow-[0_1px_2px_rgba(35,33,43,.06)]",
      )}
    >
      {children}
      {count ? <span className="ml-auto text-xs font-normal text-muted-foreground">{count}</span> : null}
      {badge ? <Badge n={badge} className="ml-auto" /> : null}
    </Link>
  );
}

export function useWithOthersCount() {
  const { tasks, personById } = useStore();
  return tasks.filter((t) => {
    if (t.status === "done") return false;
    if (t.status === "waiting") return true;
    const a = t.assignee_id ? personById.get(t.assignee_id) : undefined;
    return a?.type === "person" || a?.type === "org";
  }).length;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { domains, inbox, sentBack, isOwner, me, previewPerson, exitPreview } = useStore();
  const router = useRouter();
  // A team member's badge counts what Neta sent back to them; the owner's counts her Inbox.
  const inboxBadge = isOwner ? inbox.length : sentBack.filter((t) => !!me?.user_id && t.created_by === me.user_id).length;
  const othersCount = useWithOthersCount();

  return (
    <div className="flex min-h-dvh flex-1">
      {/* Desktop sidebar */}
      <nav aria-label="Main" className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col gap-1 px-4 py-7 md:flex">
        <Link href="/" className="mb-6 px-2.5">
          <Logo />
        </Link>
        <NavLink href="/" active={pathname === "/"}>
          ✨ Home
        </NavLink>
        <NavLink href="/inbox" active={pathname === "/inbox"} badge={inboxBadge}>
          📥 Inbox
        </NavLink>
        <NavLink href="/others" active={pathname === "/others"} count={othersCount}>
          🤝 With Others
        </NavLink>
        <NavLink href="/search" active={pathname === "/search"}>
          🔎 Search
        </NavLink>
        {!previewPerson && (
          <>
            <NavLink href="/review" active={pathname === "/review"}>
              🔍 Review
            </NavLink>
            <NavLink href="/timesheet" active={pathname === "/timesheet"}>
              ⏱ Timesheet
            </NavLink>
          </>
        )}
        <p className="px-3 pt-5 pb-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground">BUCKETS</p>
        {domains.map((d) => (
          <NavLink key={d.id} href={`/b/${d.slug}`} active={pathname === `/b/${d.slug}`}>
            <span className={cn("size-2.5 rounded-[4px]", BUCKET_STYLE[d.slug].dot)} aria-hidden="true" />
            {d.name}
          </NavLink>
        ))}
        <p className="px-3 pt-5 pb-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground">TEAM</p>
        <NavLink href="/people" active={pathname === "/people"}>
          👥 People
        </NavLink>
        <div className="mt-auto">
          <NavLink href="/settings" active={pathname === "/settings"}>
            ⚙️ Settings
          </NavLink>
        </div>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        {previewPerson && (
          <div
            role="status"
            className="sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-ai-tint px-4 py-2.5 text-[13px] text-ai-ink md:px-8 md:pl-4"
          >
            <span className="font-semibold">👀 Seeing the app as {previewPerson.name}</span>
            <span className="opacity-80">Read-only: what they see when they sign in.</span>
            <button
              type="button"
              onClick={() => {
                exitPreview();
                router.push("/people");
              }}
              className="ml-auto rounded-xl bg-card px-3 py-1.5 font-semibold text-foreground shadow-[inset_0_0_0_1px_var(--input)]"
            >
              ✕ Exit preview
            </button>
          </div>
        )}
        {children}
      </div>
      <TimerPill />

      {/* Phone bottom bar */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-card px-1.5 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
      >
        {[
          { href: "/", icon: "✨", label: "Home", active: pathname === "/" },
          { href: "/inbox", icon: "📥", label: "Inbox", active: pathname === "/inbox", badge: inboxBadge },
          { href: `/b/${domains[0]?.slug ?? "personal"}`, icon: "🗂", label: "Boards", active: pathname.startsWith("/b/") },
          { href: "/others", icon: "🤝", label: "Others", active: pathname === "/others" },
          { href: "/settings", icon: "⋯", label: "More", active: ["/people", "/settings", "/review", "/timesheet", "/search"].includes(pathname) },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            className={cn(
              "flex flex-col items-center gap-0.5 py-1.5 text-[11px] text-secondary-foreground",
              item.active && "font-bold text-foreground",
            )}
          >
            <span className="relative text-lg">
              <span aria-hidden="true">{item.icon}</span>
              {"badge" in item && item.badge ? <Badge n={item.badge} className="absolute -top-1 -right-3 px-1 py-0.5 text-[10px]" /> : null}
            </span>
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
