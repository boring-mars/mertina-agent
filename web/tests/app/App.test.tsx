import { QueryClient } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "@/app/App";
import { GatewayUnreachableError } from "@/api/errors";
import type { Session } from "@/api/types";

import { errorEnvelope, FakeGateway, json } from "../gateway";
import { viewport } from "../setup";

const NOW_US = Date.now() * 1000;
const id = (n: number) => n.toString(16).padStart(32, "0");

function session(n: number, overrides: Partial<Session> = {}): Session {
  return {
    id: id(n),
    title: `Session ${n}`,
    created_at_us: NOW_US - n * 60_000_000,
    updated_at_us: NOW_US - n * 60_000_000,
    history_revision: 1,
    metadata_version: 0,
    message_count: 2,
    active_run_id: null,
    ...overrides,
  };
}

const noMessages = () => json({ items: [], through: 0, next_after: null });

function page(items: readonly Session[]) {
  return json({ items, next_cursor: null });
}

/** A Gateway whose session list stays `sessions` for every poll after the scripted replies. */
function gatewayWith(sessions: readonly Session[]) {
  const gateway = new FakeGateway().otherwise("GET /api/sessions", () => page(sessions));
  for (const item of sessions) {
    gateway
      .otherwise(`GET /api/sessions/${item.id}`, () => json(item))
      .otherwise(`GET /api/sessions/${item.id}/messages`, noMessages);
  }
  return gateway;
}

function renderApp(gateway: FakeGateway, options: { undoMs?: number } = {}) {
  const queryClient = new QueryClient();
  render(
    <App
      client={gateway.client}
      queryClient={queryClient}
      {...(options.undoMs === undefined ? {} : { undoMs: options.undoMs })}
    />,
  );
  return { queryClient, user: userEvent.setup() };
}

const sidebar = () => screen.getByRole("navigation", { name: "会话" });

function rowOf(link: HTMLElement): HTMLElement {
  const row = link.closest("li");
  if (row === null) {
    throw new Error("Session link is not in a list item");
  }
  return row;
}

describe("app shell", () => {
  it("opens the most recent session and lists sessions by day", async () => {
    renderApp(gatewayWith([session(1), session(2), session(60 * 24 * 3)]));
    await waitFor(() => {
      expect(window.location.pathname).toBe(`/sessions/${id(1)}`);
    });
    const groups = within(sidebar()).getAllByRole("region");
    expect(groups.map((group) => group.getAttribute("aria-label"))).toEqual(["今天", "最近 7 天"]);
    expect(within(sidebar()).getByRole("link", { name: /Session 1/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(await screen.findByRole("button", { name: "Session 1" })).toBeInTheDocument();
    expect(screen.getByText("rev 1 · 2 条消息")).toBeInTheDocument();
    expect(screen.getByText("已连接")).toBeInTheDocument();
  });

  it("follows links in the sidebar and the browser's back button", async () => {
    const { user } = renderApp(gatewayWith([session(1), session(2)]));
    await waitFor(() => {
      expect(window.location.pathname).toBe(`/sessions/${id(1)}`);
    });
    await user.click(within(sidebar()).getByRole("link", { name: /Session 2/ }));
    expect(window.location.pathname).toBe(`/sessions/${id(2)}`);
    expect(await screen.findByRole("button", { name: "Session 2" })).toBeInTheDocument();
    act(() => {
      window.history.back();
    });
    await waitFor(() => {
      expect(window.location.pathname).toBe(`/sessions/${id(1)}`);
    });
  });

  it("shows the intro for a session without messages", async () => {
    renderApp(gatewayWith([session(1, { message_count: 0 })]));
    expect(await screen.findByRole("heading", { name: "今天想研究什么？" })).toBeInTheDocument();
  });

  it("explains a session that no longer exists", async () => {
    window.history.replaceState(null, "", `/sessions/${id(9)}`);
    const gateway = gatewayWith([session(1)]).on(
      `GET /api/sessions/${id(9)}`,
      errorEnvelope(404, "not_found"),
    );
    const { user } = renderApp(gateway);
    expect(await screen.findByText("这个会话不存在，可能已被删除。")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "回到最近的会话" }));
    expect(window.location.pathname).toBe(`/sessions/${id(1)}`);
  });

  it("reports an unreachable Gateway and reconnects", async () => {
    const gateway = new FakeGateway()
      .on("GET /api/sessions", new GatewayUnreachableError("down"))
      .otherwise("GET /api/sessions", () => page([session(1)]))
      .otherwise(`GET /api/sessions/${id(1)}`, () => json(session(1)));
    const { user } = renderApp(gateway);
    expect(await screen.findByText("Gateway 未连接")).toBeInTheDocument();
    expect(screen.getByText("未连接")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("已重新连接 Gateway")).toBeInTheDocument();
    expect(screen.queryByText("Gateway 未连接")).not.toBeInTheDocument();
  });

  it("names a storage failure instead of calling the Gateway unreachable", async () => {
    const gateway = new FakeGateway().otherwise("GET /api/sessions", () =>
      errorEnvelope(503, "storage_unavailable"),
    );
    renderApp(gateway);
    expect(await screen.findAllByText("会话存储不可用")).not.toHaveLength(0);
    expect(screen.queryByText("Gateway 未连接")).not.toBeInTheDocument();
  });

  it("toggles and remembers the theme", async () => {
    const { user } = renderApp(gatewayWith([]));
    await user.click(screen.getByRole("button", { name: "切换明暗" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("mertina:theme")).toBe("dark");
    await user.click(screen.getByRole("button", { name: "切换明暗" }));
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("overlays the sidebar on a phone and closes it after choosing a session", async () => {
    viewport.width = 375;
    const { user } = renderApp(gatewayWith([session(1), session(2)]));
    const aside = screen.getByRole("complementary", { hidden: true });
    expect(aside).toHaveAttribute("inert");
    await user.click(await screen.findByRole("button", { name: "展开侧边栏" }));
    expect(aside).not.toHaveAttribute("inert");
    await user.click(within(sidebar()).getByRole("link", { name: /Session 2/ }));
    await waitFor(() => {
      expect(aside).toHaveAttribute("inert");
    });
  });
});

describe("session management", () => {
  it("creates a session and opens it", async () => {
    const created = session(7, { title: "新对话", message_count: 0, updated_at_us: NOW_US });
    const gateway = new FakeGateway()
      .on("GET /api/sessions", page([]))
      .otherwise("GET /api/sessions", () => page([created]))
      .on("POST /api/sessions", json(created, 201))
      .otherwise(`GET /api/sessions/${created.id}`, () => json(created));
    const { user } = renderApp(gateway);
    expect(await screen.findByText("新建一个对话开始吧。")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /新建对话/ }));
    await waitFor(() => {
      expect(window.location.pathname).toBe(`/sessions/${created.id}`);
    });
    expect(gateway.requestsTo("POST /api/sessions")[0]?.body).toEqual({ title: "新对话" });
    expect(await within(sidebar()).findByRole("link", { name: /新对话/ })).toBeInTheDocument();
  });

  it("reuses an untouched new session instead of creating another", async () => {
    const blank = session(3, { title: "新对话", message_count: 0 });
    const gateway = gatewayWith([session(1), blank]);
    const { user } = renderApp(gateway);
    await within(sidebar()).findByRole("link", { name: /Session 1/ });
    await user.keyboard("{Control>}{Shift>}o{/Shift}{/Control}");
    await waitFor(() => {
      expect(window.location.pathname).toBe(`/sessions/${blank.id}`);
    });
    expect(gateway.requestsTo("POST /api/sessions")).toHaveLength(0);
  });

  it("renames from the sidebar with the expected version, and can undo", async () => {
    const original = session(1, { metadata_version: 4 });
    const renamed = { ...original, title: "Trip plan", metadata_version: 5 };
    const restored = { ...original, metadata_version: 6 };
    const gateway = gatewayWith([original]).on(
      `PATCH /api/sessions/${original.id}`,
      json(renamed),
      json(restored),
    );
    const { user } = renderApp(gateway);
    const link = await within(sidebar()).findByRole("link", { name: /Session 1/ });
    await user.click(within(rowOf(link)).getByRole("button", { name: "重命名" }));
    const field = within(sidebar()).getByRole("textbox", { name: "会话标题" });
    await user.clear(field);
    await user.type(field, "Trip plan{Enter}");
    expect(await within(sidebar()).findByRole("link", { name: /Trip plan/ })).toBeInTheDocument();
    expect(gateway.requestsTo(`PATCH /api/sessions/${original.id}`)[0]?.body).toEqual({
      title: "Trip plan",
      expected_version: 4,
    });
    await user.click(screen.getByRole("button", { name: "撤销" }));
    await waitFor(() => {
      expect(gateway.requestsTo(`PATCH /api/sessions/${original.id}`)[1]?.body).toEqual({
        title: "Session 1",
        expected_version: 5,
      });
    });
  });

  it("renames from the header, and Escape cancels", async () => {
    const original = session(1);
    const gateway = gatewayWith([original]).on(
      `PATCH /api/sessions/${original.id}`,
      json({ ...original, title: "Header title", metadata_version: 1 }),
    );
    const { user } = renderApp(gateway);
    await user.click(await screen.findByRole("button", { name: "Session 1" }));
    await user.keyboard("{Escape}");
    expect(gateway.requestsTo(`PATCH /api/sessions/${original.id}`)).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Session 1" }));
    const field = screen.getByRole("textbox", { name: "会话标题" });
    await user.clear(field);
    await user.type(field, "Header title{Enter}");
    expect(await screen.findByRole("button", { name: "Header title" })).toBeInTheDocument();
  });

  it("does not send a rename that changes nothing", async () => {
    const gateway = gatewayWith([session(1)]);
    const { user } = renderApp(gateway);
    await user.click(await screen.findByRole("button", { name: "Session 1" }));
    await user.type(screen.getByRole("textbox", { name: "会话标题" }), "{Enter}");
    expect(gateway.requestsTo(`PATCH /api/sessions/${id(1)}`)).toHaveLength(0);
  });

  it("refreshes the title when someone else renamed the session first", async () => {
    const original = session(1);
    const theirs = { ...original, title: "Their title", metadata_version: 1 };
    let renamedElsewhere = false;
    const gateway = new FakeGateway()
      .otherwise("GET /api/sessions", () => page([renamedElsewhere ? theirs : original]))
      .otherwise(`GET /api/sessions/${original.id}`, () =>
        json(renamedElsewhere ? theirs : original),
      )
      .on(`PATCH /api/sessions/${original.id}`, () => {
        renamedElsewhere = true;
        return errorEnvelope(409, "conflict");
      });
    const { user } = renderApp(gateway);
    await user.click(await screen.findByRole("button", { name: "Session 1" }));
    await user.type(screen.getByRole("textbox", { name: "会话标题" }), " mine{Enter}");
    expect(await screen.findByText("标题已在别处修改，已刷新为最新标题")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Their title" })).toBeInTheDocument();
  });

  it("hides a deleted session at once and restores it on undo without calling the Gateway", async () => {
    const gateway = gatewayWith([session(1), session(2)]);
    const { user } = renderApp(gateway, { undoMs: 200 });
    const link = await within(sidebar()).findByRole("link", { name: /Session 2/ });
    await user.click(within(rowOf(link)).getByRole("button", { name: "删除" }));
    expect(within(sidebar()).queryByRole("link", { name: /Session 2/ })).not.toBeInTheDocument();
    expect(screen.getByText("已删除「Session 2」")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "撤销" }));
    expect(within(sidebar()).getByRole("link", { name: /Session 2/ })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(gateway.requestsTo(`DELETE /api/sessions/${id(2)}`)).toHaveLength(0);
  });

  it("deletes after the undo window and moves away from the deleted session", async () => {
    let deleted = false;
    const gateway = new FakeGateway()
      .otherwise("GET /api/sessions", () => page(deleted ? [session(2)] : [session(1), session(2)]))
      .otherwise(`GET /api/sessions/${id(1)}`, () => json(session(1)))
      .otherwise(`GET /api/sessions/${id(2)}`, () => json(session(2)))
      .on(`DELETE /api/sessions/${id(1)}`, () => {
        deleted = true;
        return new Response(null, { status: 204 });
      });
    const { user } = renderApp(gateway, { undoMs: 50 });
    await waitFor(() => {
      expect(window.location.pathname).toBe(`/sessions/${id(1)}`);
    });
    const link = within(sidebar()).getByRole("link", { name: /Session 1/ });
    await user.click(within(rowOf(link)).getByRole("button", { name: "删除" }));
    expect(window.location.pathname).toBe(`/sessions/${id(2)}`);
    await waitFor(() => {
      expect(gateway.requestsTo(`DELETE /api/sessions/${id(1)}`)).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(within(sidebar()).queryByRole("link", { name: /Session 1/ })).not.toBeInTheDocument();
  });

  it("restores a session whose deletion the Gateway refused", async () => {
    const gateway = gatewayWith([session(1), session(2)]).on(
      `DELETE /api/sessions/${id(2)}`,
      errorEnvelope(409, "conflict"),
    );
    const { user } = renderApp(gateway, { undoMs: 20 });
    const link = await within(sidebar()).findByRole("link", { name: /Session 2/ });
    await user.click(within(rowOf(link)).getByRole("button", { name: "删除" }));
    expect(await screen.findByText("会话正在运行，不能删除")).toBeInTheDocument();
    expect(await within(sidebar()).findByRole("link", { name: /Session 2/ })).toBeInTheDocument();
  });

  it("confirms a waiting deletion when the page is left", async () => {
    const gateway = gatewayWith([session(1), session(2)]).on(
      `DELETE /api/sessions/${id(2)}`,
      new Response(null, { status: 204 }),
    );
    const { user } = renderApp(gateway, { undoMs: 60_000 });
    const link = await within(sidebar()).findByRole("link", { name: /Session 2/ });
    await user.click(within(rowOf(link)).getByRole("button", { name: "删除" }));
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    await waitFor(() => {
      expect(gateway.requestsTo(`DELETE /api/sessions/${id(2)}`)).toHaveLength(1);
    });
  });

  it("does not offer to delete a session with a run in progress", async () => {
    renderApp(gatewayWith([session(1), session(2, { active_run_id: "f".repeat(32) })]));
    const link = await within(sidebar()).findByRole("link", { name: /Session 2/ });
    expect(within(link).getByText("运行中…")).toBeInTheDocument();
    expect(within(rowOf(link)).getByRole("button", { name: "删除" })).toBeDisabled();
  });
});

describe("background runs", () => {
  it("marks a session with a new reply when its run ends elsewhere", async () => {
    const running = session(2, { active_run_id: "f".repeat(32) });
    const done = session(2, { updated_at_us: NOW_US });
    let finished = false;
    const gateway = new FakeGateway()
      .otherwise("GET /api/sessions", () =>
        page(finished ? [done, session(1)] : [session(1), running]),
      )
      .otherwise(`GET /api/sessions/${id(1)}`, () => json(session(1)))
      .otherwise(`GET /api/sessions/${id(2)}`, () => json(done));
    const { queryClient, user } = renderApp(gateway);
    await within(sidebar()).findByText("运行中…");
    finished = true;
    await act(() => queryClient.invalidateQueries({ queryKey: ["sessions", "list"] }));
    expect(await screen.findByText("「Session 2」有新回复")).toBeInTheDocument();
    const link = within(sidebar()).getByRole("link", { name: /Session 2/ });
    expect(within(link).getByText("有新回复")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "查看" }));
    expect(window.location.pathname).toBe(`/sessions/${id(2)}`);
    expect(within(link).queryByText("有新回复")).not.toBeInTheDocument();
  });

  it("does not announce a reply in the session being viewed", async () => {
    let finished = false;
    const gateway = new FakeGateway()
      .otherwise("GET /api/sessions", () =>
        page([session(1, { active_run_id: finished ? null : "f".repeat(32) })]),
      )
      .otherwise(`GET /api/sessions/${id(1)}`, () => json(session(1)));
    const { queryClient } = renderApp(gateway);
    await within(sidebar()).findByText("运行中…");
    await waitFor(() => {
      expect(window.location.pathname).toBe(`/sessions/${id(1)}`);
    });
    finished = true;
    await act(() => queryClient.invalidateQueries({ queryKey: ["sessions", "list"] }));
    await waitFor(() => {
      expect(within(sidebar()).queryByText("运行中…")).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/有新回复/)).not.toBeInTheDocument();
  });
});

describe("command palette", () => {
  it("opens with the shortcut, filters sessions and jumps to one", async () => {
    const { user } = renderApp(gatewayWith([session(1), session(2, { title: "Tokyo walks" })]));
    await within(sidebar()).findByRole("link", { name: /Tokyo walks/ });
    await user.keyboard("{Control>}k{/Control}");
    const dialog = screen.getByRole("dialog", { name: "搜索或跳转" });
    await user.type(within(dialog).getByRole("combobox"), "tokyo");
    expect(
      within(dialog)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Tokyo walks"]);
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.location.pathname).toBe(`/sessions/${id(2)}`);
  });

  it("runs commands, moves with the arrow keys and closes with Escape", async () => {
    const { user } = renderApp(gatewayWith([session(1)]));
    await within(sidebar()).findByRole("link", { name: /Session 1/ });
    await user.click(screen.getByRole("button", { name: /搜索或跳转/ }));
    const dialog = screen.getByRole("dialog");
    const options = () => within(dialog).getAllByRole("option");
    expect(options().map((option) => option.textContent)).toEqual([
      expect.stringContaining("新建对话"),
      "切换明暗",
      expect.stringContaining("本轮详情"),
      "Session 1",
    ]);
    expect(options()[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowDown}");
    expect(options()[1]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(options()[3]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(document.documentElement.dataset.theme).toBe("dark");
    await user.keyboard("{Control>}k{/Control}");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says when nothing matches", async () => {
    const { user } = renderApp(gatewayWith([session(1)]));
    await within(sidebar()).findByRole("link", { name: /Session 1/ });
    await user.keyboard("{Control>}k{/Control}");
    await user.keyboard("zzz");
    expect(screen.getByText("没有找到“zzz”")).toBeInTheDocument();
  });
});
