import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ToolCard, type ToolView } from "@/chat/ToolCard";

const tool = (overrides: Partial<ToolView>): ToolView => ({
  key: "k",
  name: "lookup",
  status: "ok",
  durationS: 0.25,
  arguments: { query: "tokyo" },
  ...overrides,
});

describe("ToolCard", () => {
  it("stays open while a call runs and shows each call's arguments", () => {
    render(
      <ToolCard
        tools={[tool({ key: "a", status: "running", durationS: null }), tool({ key: "b" })]}
      />,
    );
    expect(screen.getByRole("button", { name: /正在调用 2 个工具 · 1 个进行中/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getAllByText('query: "tokyo"')).toHaveLength(2);
  });

  it("collapses once every call succeeded, and opens on request", async () => {
    render(<ToolCard tools={[tool({})]} />);
    const header = screen.getByRole("button", { name: /调用了 1 个工具/ });
    expect(header).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(header);
    expect(header).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(screen.getByRole("button", { name: /lookup/ }));
    expect(screen.getByText("参数")).toBeInTheDocument();
  });

  it("keeps a failed call visible", () => {
    render(<ToolCard tools={[tool({ key: "a" }), tool({ key: "b", status: "error" })]} />);
    expect(screen.getByRole("button", { name: /1 个出错/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("names the tool the model is still preparing, and explains withheld arguments", () => {
    render(<ToolCard tools={[tool({ arguments: null, status: "running" })]} generating="search" />);
    expect(screen.getByText("准备调用 search")).toBeInTheDocument();
    expect(screen.getByText("参数太长，没有随事件发送")).toBeInTheDocument();
  });
});
