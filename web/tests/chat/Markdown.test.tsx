import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ToastProvider } from "@/app/toasts";
import { Markdown } from "@/chat/Markdown";

function renderMarkdown(text: string) {
  return render(
    <ToastProvider>
      <Markdown text={text} />
    </ToastProvider>,
  );
}

describe("Markdown", () => {
  it("never renders raw HTML from model output", () => {
    const { container } = renderMarkdown(
      'Look <img src=x onerror="alert(1)"> and <script>alert(2)</script>\n\n<b>bold?</b>',
    );
    expect(container.querySelector("img, script, b")).toBeNull();
  });

  it("drops javascript: links and opens other links safely in a new tab", () => {
    renderMarkdown("[bad](javascript:alert(1)) and [docs](https://example.com/docs)");
    expect(screen.getByText("bad").closest("a")?.getAttribute("href") ?? "").not.toContain(
      "javascript",
    );
    const link = screen.getByRole("link", { name: "docs" });
    expect(link).toHaveAttribute("href", "https://example.com/docs");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("renders GitHub tables, inline code and fenced code with a copy button", () => {
    const { container } = renderMarkdown(
      "| a | b |\n|---|---|\n| 1 | 2 |\n\nUse `x`.\n\n```python\nprint(1)\n```",
    );
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("x").tagName).toBe("CODE");
    expect(container.querySelector("pre code")?.textContent).toBe("print(1)");
    expect(screen.getByText("python")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "复制" })).toBeInTheDocument();
  });
});
