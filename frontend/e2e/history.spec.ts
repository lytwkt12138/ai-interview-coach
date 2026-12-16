import { expect, test, type APIRequestContext } from "@playwright/test";

/**
 * E2E 用例：历史页
 * 通过接口直接造一条练习记录，然后在页面上验证：
 *   列表出现 → 展开详情 → 删除（确认弹窗）→ 从列表消失
 */

async function createPractice(
  request: APIRequestContext,
  jobTitle: string,
): Promise<number> {
  const response = await request.post("/api/practices", {
    data: {
      job_title: jobTitle,
      jd: "负责大模型应用的后端开发与前端联调，熟悉 Python 与 Docker。",
      result: {
        total_score: 60,
        summary: "序号测试记录",
        items: [{ question: "Q1", answer: "A1", score: 60, comment: "ok" }],
      },
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).id;
}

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

test("历史页：按列表位置显示“第 N 条”，详情显示数据库编号", async ({ page, request }) => {
  const stamp = Date.now();
  const olderTitle = `E2E 序号甲-${stamp}`;
  const newerTitle = `E2E 序号乙-${stamp}`;
  await createPractice(request, olderTitle);
  const newerId = await createPractice(request, newerTitle);

  await page.goto("/history");
  // 等真实卡片出现（避免把加载骨架当成第一条记录）
  await expect(
    page.locator("ul > li").filter({ hasText: newerTitle }),
  ).toBeVisible({ timeout: 15_000 });
  const cards = page.locator("ul > li");

  // 列表里每张卡片的“第 N 条”必须与它的位置一致（不受数据库 id 跳号影响）
  const total = await cards.count();
  for (let index = 0; index < total; index += 1) {
    await expect(cards.nth(index)).toContainText(`第 ${index + 1} 条`);
  }

  // 最新创建的那条排在第一张卡片，展开后显示“记录编号：#<数据库 id>”
  const newest = page.locator("ul > li").filter({ hasText: newerTitle });
  await expect(newest).toContainText("第 1 条");
  await newest.getByRole("button", { name: "查看详情" }).click();
  await expect(newest).toContainText(`记录编号：#${newerId}`);

  // 清理：删掉自己造的两条，剩余列表重新从“第 1 条”编号
  page.once("dialog", (dialog) => void dialog.accept());
  await newest.getByRole("button", { name: "删除" }).click();
  await expect(page.locator("ul > li").filter({ hasText: newerTitle })).toHaveCount(0);

  const older = page.locator("ul > li").filter({ hasText: olderTitle });
  page.once("dialog", (dialog) => void dialog.accept());
  await older.getByRole("button", { name: "删除" }).click();
  await expect(page.locator("ul > li").filter({ hasText: olderTitle })).toHaveCount(0);

  // 如果还有其他记录，第一条应该重新显示“第 1 条”
  if ((await page.locator("ul > li").count()) > 0) {
    await expect(page.locator("ul > li").first()).toContainText("第 1 条");
  }
});
