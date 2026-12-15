import { expect, test, type Page } from "@playwright/test";

/**
 * E2E 用例 1：主流程
 * 出题 → 开始答题 → 刷新恢复 → 逐题作答 → 提交评分 → 保存 → 历史查看 → 删除
 */

async function fillAllAnswers(page: Page): Promise<void> {
  const answers = page.locator('textarea[id^="answer-"]');
  const count = await answers.count();
  for (let i = 0; i < count; i += 1) {
    await answers.nth(i).fill(`第 ${i + 1} 题的回答：使用 FastAPI 与 Docker 实现，并补充了测试。`);
  }
}

test("出题 → 答题 → 评分 → 保存 → 历史 → 删除", async ({ page }) => {
  const jobTitle = `E2E 主流程岗-${Date.now()}`;
  const jd =
    "负责大模型应用的后端开发与前端联调，熟悉 Python、FastAPI、React、Docker 与 CI/CD。";

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "出题", level: 1 })).toBeVisible();

  await page.getByLabel("岗位名称").fill(jobTitle);
  await page.getByLabel("职位描述（JD）").fill(jd);
  await page.getByLabel("题目数量").selectOption("2");
  await page.getByRole("button", { name: "生成面试题" }).click();

  // 等待生成结果（真实 LLM 可能 3~5 秒，CI 里是 Mock 会更快）
  await expect(
    page.getByRole("heading", { name: "为你生成的面试题" }),
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("ol > li")).toHaveCount(2);

  // 进入答题页
  await page.getByRole("button", { name: /开始答题/ }).click();
  await expect(page).toHaveURL(/\/practice$/);
  await expect(page.getByRole("heading", { name: "答题", level: 1 })).toBeVisible();
  await expect(page.locator('textarea[id^="answer-"]')).toHaveCount(2);

  // 刷新：题目应从 localStorage 恢复
  await page.reload();
  await expect(page.getByRole("heading", { name: "答题", level: 1 })).toBeVisible();
  await expect(page.locator('textarea[id^="answer-"]')).toHaveCount(2);

  // 未全部作答时按钮禁用
  const submit = page.getByRole("button", { name: "提交评分" });
  await expect(submit).toBeDisabled();

  // 逐题作答
  await fillAllAnswers(page);
  await expect(submit).toBeEnabled();

  // 提交评分
  await submit.click();
  await expect(
    page.getByRole("heading", { name: "评分结果" }),
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("/ 100 总分")).toBeVisible();

  // 保存到历史
  await page.getByRole("button", { name: "保存到历史记录" }).click();
  await expect(page.getByText(/已保存到历史记录/)).toBeVisible({ timeout: 15_000 });

  // 去历史页
  await page.getByRole("link", { name: "查看历史记录" }).click();
  await expect(page).toHaveURL(/\/history$/);
  await expect(page.getByRole("heading", { name: "历史记录", level: 1 })).toBeVisible();

  const card = page.locator("ul > li").filter({ hasText: jobTitle });
  await expect(card).toBeVisible({ timeout: 15_000 });

  // 展开详情
  await card.getByRole("button", { name: "查看详情" }).click();
  await expect(card.getByText("逐题答案与评语")).toBeVisible();
  await expect(card.getByText("第 1 题的回答")).toBeVisible();

  // 删除（确认对话框）
  page.once("dialog", (dialog) => void dialog.accept());
  await card.getByRole("button", { name: "删除" }).click();
  await expect(page.locator("ul > li").filter({ hasText: jobTitle })).toHaveCount(0);
});

test("答题页没有草稿时显示空状态", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("practice:draft"));

  await page.goto("/practice");
  await expect(page.getByText("还没有题目")).toBeVisible();
  await expect(page.getByRole("link", { name: "去出题" })).toBeVisible();
});
