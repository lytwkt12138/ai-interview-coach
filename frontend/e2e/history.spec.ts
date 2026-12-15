import { expect, test } from "@playwright/test";

/**
 * E2E 用例：历史页
 * 通过接口直接造一条练习记录，然后在页面上验证：
 *   列表出现 → 展开详情 → 删除（确认弹窗）→ 从列表消失
 */

test("历史页：展开练习详情并删除", async ({ page, request }) => {
  const jobTitle = `E2E 历史岗-${Date.now()}`;

  const create = await request.post("/api/practices", {
    data: {
      job_title: jobTitle,
      jd: "负责大模型应用的后端开发与前端联调，熟悉 Python 与 Docker。",
      result: {
        total_score: 88,
        summary: "整体表现良好，建议补充具体案例。",
        items: [
          {
            question: "什么是依赖注入？",
            answer: "FastAPI 通过 Depends 注入依赖，测试时可覆盖。",
            score: 88,
            comment: "回答准确，表述清楚。",
          },
        ],
      },
    },
  });
  expect(create.status()).toBe(201);

  await page.goto("/history");
  await expect(page.getByRole("heading", { name: "历史记录", level: 1 })).toBeVisible();

  const card = page.locator("ul > li").filter({ hasText: jobTitle });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.getByText("总分 88")).toBeVisible();

  await card.getByRole("button", { name: "查看详情" }).click();
  await expect(card.getByText("逐题答案与评语")).toBeVisible();
  await expect(card.getByText("什么是依赖注入？")).toBeVisible();
  await expect(card.getByText("回答准确，表述清楚。")).toBeVisible();

  page.once("dialog", (dialog) => void dialog.accept());
  await card.getByRole("button", { name: "删除" }).click();
  await expect(page.locator("ul > li").filter({ hasText: jobTitle })).toHaveCount(0);
});
