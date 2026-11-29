// Small helpers for time tracking: parsing what people type, and showing durations.

export const LONG_TIMER_MINUTES = 180;

/** 90 → "1:30", 5 → "0:05". */
export function hm(minutes: number) {
  const m = Math.max(0, Math.round(minutes));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

/** 90 → "1h 30m", 45 → "45m", 120 → "2h". */
export function friendly(minutes: number) {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r}m`;
  return r ? `${h}h ${r}m` : `${h}h`;
}

/** 90 → "1.5", 50 → "0.83" (for spreadsheets). */
export function decimalHours(minutes: number) {
  return String(Math.round((minutes / 60) * 100) / 100);
}

/** Seconds since a timestamp, as "0:42:07". */
export function clock(fromIso: string, now: number) {
  const s = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function minutesBetween(fromIso: string, toMs: number) {
  return Math.max(0, Math.round((toMs - new Date(fromIso).getTime()) / 60000));
}

function toMinutesOfDay(t: string) {
  const m = t.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ap = m[3]?.toLowerCase();
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export type ParsedTime = { minutes: number; start?: string; end?: string } | null;

/**
 * Understands: "45m", "45", "1h", "1h30", "1h 30m", "1:30", "1.5h", "1.5",
 * and ranges "10:00-11:15", "10–11:15", "9am-1pm". Ranges return start/end as "HH:MM".
 */
export function parseTime(input: string): ParsedTime {
  const r = parseRaw(input);
  return r && r.minutes > 0 ? r : null;
}

function parseRaw(input: string): ParsedTime {
  const s = input.trim().toLowerCase().replace(/[–—]/g, "-").replace(/\s+to\s+/g, "-");
  if (!s) return null;

  const range = s.split("-");
  if (range.length === 2 && range[0].trim() && range[1].trim()) {
    const a = toMinutesOfDay(range[0]);
    const b = toMinutesOfDay(range[1]);
    if (a == null || b == null) return null;
    const minutes = b >= a ? b - a : b + 1440 - a;
    const fmt = (x: number) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
    return minutes > 0 ? { minutes, start: fmt(a), end: fmt(b) } : null;
  }

  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d+):(\d{2})$/))) return { minutes: Number(m[1]) * 60 + Number(m[2]) };
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?\s*(?:(\d+)\s*(?:m(?:in(?:utes?)?)?)?)?$/)))
    return { minutes: Math.round(Number(m[1]) * 60) + Number(m[2] ?? 0) };
  if ((m = s.match(/^(\d+)\s*m(?:in(?:utes?)?)?$/))) return { minutes: Number(m[1]) };
  if ((m = s.match(/^\d+\.\d+$/))) return { minutes: Math.round(Number(s) * 60) };
  if ((m = s.match(/^\d+$/))) return { minutes: Number(s) };
  return null;
}

/** A local date + "HH:MM" as an ISO timestamp (browser time zone). */
export function localIso(date: string, time: string) {
  return new Date(`${date}T${time}:00`).toISOString();
}

/** Start/end timestamps for a typed range; an end before the start means it ran past midnight. */
export function rangeIso(date: string, start: string, end: string) {
  const s = localIso(date, start);
  let e = localIso(date, end);
  if (e <= s) e = new Date(new Date(e).getTime() + 86400000).toISOString();
  return { startedAt: s, endedAt: e };
}

/** "HH:MM" of a timestamp in the browser's time zone. */
export function timeOfDay(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
