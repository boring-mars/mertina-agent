/** Day groups and relative times for the session list, in the viewer's local time zone. */

import { copy } from "@/app/copy";
import type { Session } from "@/api/types";

export type SessionGroup = "today" | "yesterday" | "week" | "earlier";

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Calendar days between `then` and `now` (0 for today), by local midnight. */
function daysAgo(then: Date, now: Date): number {
  return Math.round((startOfDay(now) - startOfDay(then)) / DAY_MS);
}

export function groupOf(updatedAtUs: number, now: Date): SessionGroup {
  const days = daysAgo(new Date(updatedAtUs / 1000), now);
  if (days <= 0) {
    return "today";
  }
  if (days === 1) {
    return "yesterday";
  }
  return days < 7 ? "week" : "earlier";
}

export interface SessionGroupItems {
  readonly group: SessionGroup;
  readonly sessions: readonly Session[];
}

/** Split a most-recent-first list into consecutive day groups, keeping its order. */
export function groupSessions(sessions: readonly Session[], now: Date): SessionGroupItems[] {
  const groups: { group: SessionGroup; sessions: Session[] }[] = [];
  for (const session of sessions) {
    const group = groupOf(session.updated_at_us, now);
    const last = groups.at(-1);
    if (last?.group === group) {
      last.sessions.push(session);
    } else {
      groups.push({ group, sessions: [session] });
    }
  }
  return groups;
}

function clock(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** "刚刚", "5 分钟前", "3 小时前", "昨天 21:40", or a date. */
export function relativeTime(updatedAtUs: number, now: Date): string {
  const then = new Date(updatedAtUs / 1000);
  const elapsedMs = now.getTime() - then.getTime();
  if (elapsedMs < 60_000) {
    return copy.time.justNow;
  }
  const days = daysAgo(then, now);
  if (days <= 0) {
    const minutes = Math.floor(elapsedMs / 60_000);
    return minutes < 60
      ? copy.time.minutesAgo(minutes)
      : copy.time.hoursAgo(Math.floor(minutes / 60));
  }
  if (days === 1) {
    return copy.time.yesterdayAt(clock(then));
  }
  const sameYear = then.getFullYear() === now.getFullYear();
  const date = `${then.getMonth() + 1}月${then.getDate()}日`;
  return sameYear ? date : `${then.getFullYear()}年${date}`;
}
