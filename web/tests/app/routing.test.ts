import { describe, expect, it } from "vitest";

import { navigate, parseRoute, sessionPath } from "@/app/routing";

const ID = "0123456789abcdef0123456789abcdef";

describe("parseRoute", () => {
  it.each([
    ["/", { name: "home" }],
    [`/sessions/${ID}`, { name: "session", sessionId: ID }],
    [`/sessions/${ID}/`, { name: "session", sessionId: ID }],
    ["/sessions/not-an-id", { name: "notFound" }],
    [`/sessions/${ID.toUpperCase()}`, { name: "notFound" }],
    ["/settings", { name: "notFound" }],
  ])("parses %s", (path, route) => {
    expect(parseRoute(path)).toEqual(route);
  });

  it("builds session paths that parse back", () => {
    expect(parseRoute(sessionPath(ID))).toEqual({ name: "session", sessionId: ID });
  });
});

describe("navigate", () => {
  it("pushes or replaces history entries", () => {
    const length = window.history.length;
    navigate(sessionPath(ID));
    expect(window.location.pathname).toBe(sessionPath(ID));
    expect(window.history.length).toBe(length + 1);
    navigate("/", { replace: true });
    expect(window.location.pathname).toBe("/");
    expect(window.history.length).toBe(length + 1);
  });
});
