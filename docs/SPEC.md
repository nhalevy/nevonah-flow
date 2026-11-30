# NEVONAH FLOW — Product Spec (v1)

A calm, ADHD-friendly command center for three areas of life. Between Todoist (too simple) and Monday/Asana (too much). Built around "Who Not How": for every task, ask *who* can do it.

Status: **draft for approval** · Last updated 2026-11-18

---

## 1. Principles

1. **Minimum input.** A task needs only a name. Everything else is optional and hidden until needed.
2. **One focused list.** "Focus Today" is the home screen. Everything else is one tap away, never in the way.
3. **Delegation is first-class.** Assigning to someone else unlocks a clear brief and a one-click email.
4. **Calm, adult-cute visuals.** Warm, soft, rounded, a few emojis — not childish, not "girly", not a spreadsheet.
5. **AI-friendly.** Claude (and later other tools) can add and update tasks for me.
6. **No notifications.** Ever, in v1.

---

## 2. Structure

### Domains (fixed, 3)
| Domain | Color | Projects |
|---|---|---|
| 💜 Personal | purple | 👨‍👩‍👧 Kids & Family · 🌸 Elianna · 📄 Admin & Health |
| 🩷 Nevonah | pink | 🤝 Clients · 🚀 Business Dev · 👥 Team & Hiring |
| 🩵 Chabad TMR | teal | ⚙️ Salesforce & Automations · 💰 Finance & Payments · 📬 Other |

- Projects are editable (add / rename / reorder / archive / pick emoji). Aim: 2–4 per domain.
- No separate "Category" field.

### People (the "Who" list)
- Fields: **Name**, **Email** (optional), **Type** (Person / Organization / AI), **Domains** (one or more), **Active / Inactive**.
- A person appears in the assignee picker **only for tasks in their domains** (the babysitter never shows up in Nevonah).
- "Me" is always available in every domain.
- Inactive people are hidden from pickers but keep their task history.
- Seeded with: Me (Neta), Claude (AI, all domains), ChatGPT (AI, all domains).

---

## 3. Task

| Field | Required | Notes |
|---|---|---|
| Name | ✅ | Hebrew or English; auto right-to-left |
| Domain + Project | defaults | Defaults to the domain/project you're viewing |
| Assignee | defaults to Me | Filtered by domain |
| Status | defaults Not Started | Not Started · In Progress · Waiting · Blocked · Done |
| Work Window | defaults This Week | Today · Tomorrow · This Week · Next Week · Someday |
| Due date | optional | Real deadline — separate from Work Window |
| Brief | optional | Shown **only when assigned to someone else** (see §5) |
| Repeat | optional | Daily · Weekly · Every 2 weeks · Monthly |
| Links | optional, many | Title + URL + auto-detected type (Claude / ChatGPT / Gemini / Google Docs / Todoist / other) |
| Notes log | optional, many | Dated entries for long text (pasted emails, instructions) |
| Waiting on | optional | A person/org I'm waiting for (separate from assignee — the task stays mine) |
| Follow-up date | optional | For delegated or waiting tasks — when to check in |

**Rules**
- Work Window ≠ Due Date.
- **Three one-click actions per task** (labels only as hover tooltips):
  - ☐ **Checkbox = ✅ All done** — always visible. Done, leaves active views (with Undo).
  - ⏳ **Waiting on others** — shown on hover (desktop) / swipe (phone). Quick "who?" picker (recent first, skippable) + optional follow-up date → status Waiting, shows in With Others; returns to my Up Next when un-waited.
  - 🌙 **Done for today** — shown on hover / swipe. One click → work window = Tomorrow, stays In Progress.
- Repeating task: when completed, the next one is created automatically with the next due date/work window.
- Work windows are relative: at the start of each day, "Tomorrow" tasks roll into "Today" (and "Next Week" into "This Week" on Sunday). Tasks are never silently pushed back.
- If a task stays in "Today" past its day (or its due date passes), it is never labelled overdue — it just asks for a new work window.

---

## 4. Screens

1. **✨ Home** — one card per bucket, side by side. On phone: bucket tabs at the top (💜 / 🩷 / 🩵), one bucket at a time, quick-add adds to the selected bucket. **Buckets are never mixed.**
   - Each card shows **Up Next**: the first 3 open tasks of that bucket (Today first, then This Week), in my drag-to-reorder order.
   - Completing a task or changing its status (e.g. to Waiting) moves it out of the 3; the next task slides up into its spot.
   - **See N more** expands the rest of that bucket's list in place.
   - **No "overdue" anywhere.** A task whose day or due date has passed shows a gentle "🗓 Its day passed — when's a better time?" with one-tap work-window buttons (Today / Tomorrow / This week / Next week).
   - Each row: checkbox, name, work window · project emoji · status, assignee avatar.
2. **Domain boards** (💜 Personal · 🩷 Nevonah · 🩵 TMR)
   - Trello-style: one column per project, tasks as cards.
   - Toggle to a simple list view.
   - Filter by work window / status / assignee.
3. **🤝 With Others** — everything delegated *or waiting on someone*, grouped by person/org, showing follow-up dates and status.
4. **🗂 All Tasks** — search + filter + sort (domain, project, status, assignee, work window, due date).
5. **👥 People** — the Who list.
6. **⚙️ Settings** — projects, "send from" email, density (comfortable / compact), API key for AI tools.

**Task detail** opens as a side panel (desktop) or bottom sheet (phone). Secondary sections are collapsible.

**Quick add** is always available (button + keyboard shortcut `N`): type a name, press Enter, done.

---

## 5. Delegation: Brief + Email

When the assignee is not Me, a **Brief** box appears with a prompt template (based on my own 4-part brief):

```
🎯 Success looks like:
💡 Why it matters:
📎 Context you'll need:
🚧 Please don't change / touch:
✅ How we'll know it's done:
```

Buttons:
- **📧 Email** — opens a pre-written email (task name, brief, due date, links) in Gmail, sent from the address in Settings (`contact@netahalevy.com`). I review and press Send. No email-account connection required in v1.
  - If that address isn't a Google account, falls back to the phone/computer's default email app.
- **📋 Copy as prompt** (AI assignees) — copies the brief formatted as a prompt to paste into Claude / ChatGPT.

---

## 6. AI & quick capture

- **Claude connector (MCP)**: from any Claude chat (desktop, web, phone): "add a TMR task…", "move X to tomorrow", "mark X done", "attach this link to X", "what's on today?".
- **Private API** with a secret key, so Make.com or other tools (e.g. Instinct later) can connect.
- **Android share target**: in the Claude / ChatGPT app → Share → NEVONAH FLOW → attach to an existing task or create a new one. (iPhone: Shortcut later.)
- **Desktop bookmark button**: saves the current page (e.g. a chat) to a task.
- AI links are references only — the app does not read chat contents.

---

## 7. Look & feel ("adult cute")

- Warm off-white background, soft muted domain colors (purple / rose / teal), deep ink text.
- Rounded cards, gentle shadows, almost no borders.
- One emoji per project and per domain; friendly illustrated empty states ("Nothing for today — enjoy the quiet ☕").
- Clear, medium-size type; comfortable + compact density.
- Subtle motion only (checkbox completion, card move). No confetti spam.
- Dark mode supported.
- Mobile-first layout; installable on the phone home screen.

---

## 8. Tech

- Next.js + TypeScript, Tailwind CSS, shadcn/ui
- Supabase (Postgres + auth + row-level security)
- Vercel hosting · GitHub repo · code lives in `C:\dev\nevonah-flow`

### Data model (multi-user-ready)

Every table belongs to a **workspace**; v1 has one workspace with one member (me). Adding teammates later = adding workspace members, no restructuring.

```
workspaces        id, name, created_at
workspace_members workspace_id, user_id, role (owner/member), created_at
domains           id, workspace_id, name, emoji, color, sort_order
projects          id, workspace_id, domain_id, name, emoji, sort_order, archived_at
people            id, workspace_id, name, email, type (person/org/ai), is_active, user_id (nullable – if they become an app user)
people_domains    person_id, domain_id
tasks             id, workspace_id, project_id, assignee_id (people), waiting_on_id (people, nullable), title, status, work_window,
                  due_date, follow_up_date, brief, repeat_rule, sort_order (my manual order within a bucket),
                  completed_at, created_by, created_at, updated_at
task_links        id, task_id, title, url, provider, created_at
task_notes        id, task_id, author_id, body, created_at
api_keys          id, workspace_id, name, key_hash, last_used_at, created_at
```

- Foreign keys, indexes on (workspace_id, work_window, status), (project_id), (assignee_id).
- Row-level security: you can only read/write rows in workspaces you're a member of.

---

## 9. Import (one-time, from `Who_Not_How_Compact_Live_Focus.xlsm`)

- Sheets **Personal / Nevonah / Chabad TMR** → domains.
- Category → mapped to the projects above (mapping shown for review before import).
- Assignee Neta → Me; Claude / ChatGPT → AI people.
- Desired Outcome + Why It Matters + Definition of Done + Next Action → combined into **Brief** (only where filled).
- Chat / Project Link + AI Tool → **Links**.
- Other Notes → a **Notes log** entry.
- **Completed tasks are skipped.**
- Duplicate detection; preview before anything is saved; nothing invented.
- "AI Chat Links" saved conversations → links (only those with URLs).

A general CSV/Excel import screen is **not** in v1 (one-time import only).

---

## 10. Not in v1

Notifications · Todoist sync · SMS/WhatsApp sending · sending email directly from the server · teammates logging in · Hebrew interface · general import screen · iPhone Shortcut.

---

## 11. Build stages

1. **Design** — 2–3 visual mockups → pick one.
2. **Foundation** — project setup, Supabase schema + security, login, GitHub repo.
3. **Core tasks** — quick add, detail panel, Focus Today, domain boards, All Tasks, People.
4. **Delegation** — Brief, email, With Others view.
5. **Import** — workbook import with preview.
6. **AI & capture** — API, Claude connector, Android share, bookmark button.
7. **Polish & deploy** — mobile testing, dark mode, deploy to Vercel, setup guide.

Each stage ends with something I can open and try.

## Upgrade Phase 1 (Nov 2026): folders, client folders, goals, tags, task colours
- **Sub-folders:** one level only (`projects.parent_id`). Nevonah's "Clients" folder is the client hub (`is_client_hub`). "+ New client" creates a sub-folder there plus the starter checklist as tasks (first step This week, the rest Someday). The checklist template lives in Settings (`workspaces.client_checklist`). The Google Drive option is a placeholder only (`client_drive_enabled`, off).
- **Boards:** columns are top-level folders. Sub-folders show inside their parent's column under small headers. Column and sub-folder names link to the folder page `/f/[id]`.
- **Goals:** optional, per folder (`goals`), with a gentle nudge after 3. `tasks.goal_id`; progress = done / linked. A task that moves folder loses its goal (a DB trigger does the same).
- **Tags:** one shared list with colours (`tags`, `task_tags`). Filter chips on boards (only tags used in that bucket) and in Search. Manage them in Settings.
- **Task colour:** 8 colours or none (`tasks.color`). Shown as a left stripe plus a soft wash in every list.
- **Migration:** `0003_folders_goals_tags.sql`. It copies all tables into the private `backup` schema first and only adds things.

## Phase 2 — Inbox

- Tasks created by someone other than Neta land in the Inbox (`tasks.in_inbox = true`, `inbox_from` = who sent it). They are kept out of Home, boards, search and the task panel (the store splits them into `inbox` / `sentBack`).
- Inbox actions: **Accept** (pick folder in any bucket + work window → joins the list), **Send back** (note → `sent_back_note`, `sent_back_at`), **Delete**. Sent-back items sit in a folded "Sent back" list with **Bring back**.
- Badge: Inbox count in the sidebar and phone bar. The Inbox refreshes quietly when the tab regains focus and every 2 minutes.
- Connector: `add_task` has `to_inbox` (default true). Claude sets it to false only when Neta asked in chat. `get_overview` lists Inbox and sent-back items; `list_tasks` hides them. When Claude updates a sent-back task it returns to the Inbox.
- REST `/api/v1/tasks` (Neta's own automations) defaults to `to_inbox: false`.
- Team members (Phase 5): a database trigger puts tasks created by any non-owner member in the Inbox.

## Phase 3 — Time tracking + timesheet

- `time_entries`: task, folder and task title snapshot (hours survive a deleted task), person, entry_date, started_at/ended_at, minutes, running, billable, note. One running timer per person (unique index). Rates can be added later per person/folder without changing entries.
- Timer: ▶ Start / ■ Stop in the task panel's ⏱ TIME section; a floating pill on every page while it runs; starting another stops the first; completing or deleting the task stops it. After 3 hours the pill asks "Still working on this?" (Keep going / Stop & fix time).
- Manual time: "45m", "1h30", "1:30", "1.5h", "10:00-11:15", "9am-1pm" plus a date. Every entry is editable (date, length, note, billable) or deletable.
- Billable: `projects.billable_default` (switch on the folder page; client folders copy Clients), `tasks.billable` (null = follow folder), entries copy the task's value when recorded.
- Timesheet (/timesheet): date presets + custom range, person, bucket, folder (a parent includes its client folders), billable. Grouped by bucket with subtotals; totals in h:mm and decimal hours; CSV export with BOM (Excel/Sheets, Hebrew safe).

## Phase 4 — Review

- `task_events` log written by a database trigger on tasks: created, completed, rescheduled (work window / window day / due date changed on an open task), inbox_received, inbox_accepted, sent_back. Each row keeps the task's folder, assignee, goal and title at that moment. History backfilled for created / completed / inbox_received; rescheduled and accepted count from Phase 4 on.
- /review: presets Today, This week, This month, Last 7, Last 30, Custom. Filters: bucket, folder (parent includes client folders), goal, tag, person (assignee for tasks, logger for time).
- Big numbers (completed, new, rescheduled, 🗓 Day passed, time + billable, inbox received/accepted), completed-per-day chart (per week past 35 days), time by bucket (billable / not), goal progress, and lists: Day passed, Due in this range, Completed, New. Open tasks open the panel and have one-tap Today / Tomorrow / This week / Next week.
- Phone: the last tab is now "⋯ More" → Settings, which links to Review, Timesheet, Search and People.

## Phase 5 — Team accounts and sharing

- Sign-in stays the email link. The owner invites from People → open a person → ✉️ Invite to app (email + folders). `people.invited_at` marks the invite; on first sign-in `bootstrap_workspace` matches the email, adds a `member` row and links `people.user_id`. Without an invite a new sign-in gets its own separate space.
- `folder_shares (person_id, project_id)`: a parent folder includes its sub-folders. Changes save right away. Remove access (`remove_member`) stops their timer, drops their membership and shares; their tasks and time stay.
- Access rules (RLS): the owner keeps full access. A member sees folders shared with them, tasks assigned to them and tasks they created; folders/buckets show only when they hold something visible. Members can't change folders, goals, people, tags (they can add tags), settings or connector keys. Time: members see and log only their own; the owner sees everyone's.
- 🔒 Personal: the database refuses to share a Personal folder, to assign a Personal task to an invited/member person, and never shows Personal rows to a member.
- Inbox: a task a member creates for themselves stays on their list; a task they give to Neta (create or reassign) lands in her Inbox (`route_to_inbox`). A member's Inbox shows what's waiting for Neta and what she sent back.
- In the app a member's own card shows as "Me" and Neta's card as "Neta" (`peopleFor` in load.ts).
