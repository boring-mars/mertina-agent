import { describe, expect, it } from "vitest";

import { highlight, languageOf } from "@/chat/highlight";

describe("languageOf", () => {
  it.each([
    ["python", "python"],
    ["PY", "python"],
    ["sh", "bash"],
    ["tsx", "tsx"],
    ["brainfuck", null],
    [undefined, null],
  ])("maps %s to %s", (name, language) => {
    expect(languageOf(name)).toBe(language);
  });
});

describe("highlight", () => {
  it("loads a language on demand and colours tokens for both themes", async () => {
    const lines = await highlight('def greet():\n    return "hi"', "python");
    expect(lines).toHaveLength(2);
    const keyword = lines?.[0]?.find((token) => token.content === "def");
    const style = keyword?.htmlStyle as Readonly<Record<string, string>> | undefined;
    expect(style?.["--shiki-light"]).toMatch(/^#/);
    expect(style?.["--shiki-dark"]).toMatch(/^#/);
  }, 20_000);

  it("returns nothing for a language it does not ship", async () => {
    expect(await highlight("x", "brainfuck")).toBeNull();
  });
});
