import { describe, expect, it } from "vitest";

import type { Session } from "@/api/types";
import { groupOf, groupSessions, relativeTime } from "@/sessions/time";

// Local time, so the tests hold in any time zone.
const NOW = new Date(2026, 10, 28, 15, 30);
const at = (...parts: [number, number, number, number, number]) =>
  new Date(...parts).getTime() * 1000;

function session(id: string, updatedAtUs: number): Session {
  return {
    id,
    title: id,
    created_at_us: 0,
    updated_at_us: updatedAtUs,
    history_revision: 0,
    metadata_version: 0,
    message_count: 0,
    active_run_id: null,
  };
}

describe("groupOf", () => {
  it.each([
    ["earlier today", at(2026, 10, 28, 0, 1), "today"],
    ["a clock slightly ahead", at(2026, 10, 28, 15, 31), "today"],
    ["just before midnight yesterday", at(2026, 10, 27, 23, 59), "yesterday"],
    ["two days ago", at(2026, 10, 26, 12, 0), "week"],
    ["six days ago", at(2026, 10, 22, 0, 0), "week"],
    ["seven days ago", at(2026, 10, 21, 23, 0), "earlier"],
    ["last year", at(2025, 0, 1, 0, 0), "earlier"],
  ])("puts %s in %s", (_name, updatedAtUs, group) => {
    expect(groupOf(updatedAtUs, NOW)).toBe(group);
  });
});

describe("groupSessions", () => {
  it("keeps the list order and starts a group at each change of day", () => {
    const sessions = [
      session("a", at(2026, 10, 28, 15, 0)),
      session("b", at(2026, 10, 28, 9, 0)),
      session("c", at(2026, 10, 27, 9, 0)),
      session("d", at(2026, 9, 1, 9, 0)),
    ];
    expect(
      groupSessions(sessions, NOW).map(({ group, sessions: items }) => [
        group,
        items.map((item) => item.id),
      ]),
    ).toEqual([
      ["today", ["a", "b"]],
      ["yesterday", ["c"]],
      ["earlier", ["d"]],
    ]);
  });

  it("returns no groups for no sessions", () => {
    expect(groupSessions([], NOW)).toEqual([]);
  });
});

describe("relativeTime", () => {
  it.each([
    ["30 seconds ago", at(2026, 10, 28, 15, 29) + 30_000_000, "刚刚"],
    ["a time slightly in the future", at(2026, 10, 28, 15, 31), "刚刚"],
    ["5 minutes ago", at(2026, 10, 28, 15, 25), "5 分钟前"],
    ["59 minutes ago", at(2026, 10, 28, 14, 31), "59 分钟前"],
    ["3 hours ago", at(2026, 10, 28, 12, 0), "3 小时前"],
    ["yesterday evening", at(2026, 10, 27, 21, 40), "昨天 21:40"],
    ["yesterday morning", at(2026, 10, 27, 8, 5), "昨天 08:05"],
    ["earlier this year", at(2026, 2, 3, 10, 0), "3月3日"],
    ["another year", at(2025, 11, 31, 10, 0), "2025年12月31日"],
  ])("describes %s", (_name, updatedAtUs, label) => {
    expect(relativeTime(updatedAtUs, NOW)).toBe(label);
  });
});
