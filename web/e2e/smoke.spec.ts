import { expect, test, type Page } from "@playwright/test";

/** Start a fresh conversation and send `message` from the composer. */
async function send(page: Page, message: string) {
  await page.goto("/");
  await page.getByRole("button", { name: /新建对话/ }).click();
  await expect(page).toHaveURL(/\/sessions\/[0-9a-f]{32}$/);
  // Wait for the new, empty conversation, so the text goes into its message box.
  await expect(page.getByRole("heading", { name: "今天想研究什么？" })).toBeVisible();
  const box = page.getByPlaceholder("给 Mertina 发消息");
  await box.fill(message);
  await box.press("Enter");
}

test("sends a message and shows the answer with its tool call", async ({ page }) => {
  await send(page, "Look it up [tool]");
  await expect(page.getByText(/Lookup finished/)).toBeVisible();
  await expect(page.getByRole("button", { name: /调用了 1 个工具/ })).toBeVisible();
  // The new conversation is named after its first message, and the turn is saved.
  await expect(page.getByRole("button", { name: "Look it up [tool]" })).toBeVisible();
  await expect(page.getByText("rev 1 · 4 条消息")).toBeVisible();
});

test("stops a running answer and keeps what was written", async ({ page }) => {
  await send(page, "Take your time [slow]");
  await expect(page.getByText("word3")).toBeVisible();
  await page.getByRole("button", { name: "停止" }).click();
  await expect(page.getByText(/rev 1 · \d+ 条消息/)).toBeVisible();
  await expect(page.getByRole("button", { name: "停止" })).toBeHidden();
  // The stub writes 40 words; a stop after a few of them keeps fewer.
  await expect(page.getByText("word39")).toBeHidden();
});

test("reattaches to a running answer after a reload", async ({ page }) => {
  await send(page, "Stream slowly [tokens]");
  const answer = page.getByText(/Mertina streams one character/).first();
  await expect(answer).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Mertina streams one character/).first()).toBeVisible();
  await expect(page.getByRole("status", { name: /生成中/ })).toBeVisible();
  // It runs to the end and is saved, with nothing lost across the reload.
  await expect(page.getByText(/rev 1 · 2 条消息/)).toBeVisible({ timeout: 20_000 });
});

test("explains a model failure and offers to send again", async ({ page }) => {
  await send(page, "Break please [fail]");
  await expect(page.getByText(/第 1\/3 次请求失败/)).toBeVisible();
  await expect(page.getByText(/模型调用失败/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "重新发送" })).toBeVisible();
});
