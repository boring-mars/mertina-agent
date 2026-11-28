import { describe, expect, it } from "vitest";

import type { Session } from "@/api/types";
import { activeRuns, finishedRuns } from "@/sessions/runs";

function session(id: string, run: string | null): Session {
  return {
    id,
    title: id,
    created_at_us: 0,
    updated_at_us: 0,
    history_revision: 0,
    metadata_version: 0,
    message_count: 0,
    active_run_id: run,
  };
}

describe("finishedRuns", () => {
  it("reports sessions whose run ended or was replaced by another", () => {
    const before = activeRuns([
      session("ended", "r1"),
      session("replaced", "r2"),
      session("running", "r3"),
      session("idle", null),
    ]);
    const now = [
      session("ended", null),
      session("replaced", "r9"),
      session("running", "r3"),
      session("idle", "r4"),
    ];
    expect(finishedRuns(before, now)).toEqual(["ended", "replaced"]);
  });

  it("ignores sessions it has not seen before and sessions that are gone", () => {
    const before = activeRuns([session("deleted", "r1")]);
    expect(finishedRuns(before, [session("new", null)])).toEqual([]);
  });
});
