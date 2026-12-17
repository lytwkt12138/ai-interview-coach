# 模块手册 03 · 前端（React + TypeScript + Tailwind v4）

> 对应目录：`frontend/`
> 一句话：**三个页面（出题 / 答题 / 历史），所有网络请求收在 `lib/api.ts`，样式用 Tailwind 类名，颜色/字体来自 `index.css` 里的 `@theme`。**

---

## 1. 文件地图

```
frontend/
├── index.html               ← 唯一 HTML 入口（<div id="root">）
├── package.json             ← 依赖与脚本（dev / build / typecheck / e2e）
├── vite.config.ts           ← 端口 5173 + /api 代理到 127.0.0.1:8000
├── tsconfig.json            ← TS 严格模式
├── playwright.config.ts     ← E2E 配置
├── nginx.conf               ← 生产：SPA 回退 + 反代 /api /docs /health
├── Dockerfile               ← 多阶段：node 构建 → nginx 托管 dist
├── e2e/                     ← Playwright 测试
└── src/
    ├── main.tsx             ← 入口：<BrowserRouter><App /></BrowserRouter>
    ├── App.tsx              ← 路由表：/ → 出题，/practice → 答题，/history → 历史
    ├── index.css            ← @import "tailwindcss"; + @theme 设计 token
    ├── components/Layout.tsx← 顶部导航 + <Outlet /> + 页脚
    ├── lib/api.ts           ← 所有接口调用 + 错误翻译
    └── pages/
        ├── GeneratePage.tsx ← 出题页
        ├── PracticePage.tsx ← 答题页（作答→评分→保存→重新评分）
        └── HistoryPage.tsx  ← 历史页（列表→展开详情→删除）
```

---

## 2. 页面与路由

```tsx
// App.tsx
<Routes>
  <Route element={<Layout />}>
    <Route index element={<GeneratePage />} />
    <Route path="practice" element={<PracticePage />} />
    <Route path="history" element={<HistoryPage />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route>
</Routes>
```

- `Layout` 里用 `<Outlet />` 占位，子页面渲染在内容区
- 导航用 `<NavLink>`，会自动带 `isActive`：当前页高亮
- `*` 兜底：乱输 URL 回首页

**刷新为何不 404**：开发期 Vite 自动回退到 index.html；生产由 nginx `try_files $uri $uri/ /index.html;` 完成。

---

## 3. 三个页面各自做了什么

### 3.1 `GeneratePage`（出题）

```
状态：jobTitle / jd / count / questions / status(idle|loading|success|error) / errorMessage
提交：handleSubmit → generateQuestions({job_title, jd, count})
成功：questions 显示成 <ol>，底部「开始答题 →」
失败：红色错误条（role="alert"）
空：虚线框提示
```

**「开始答题 →」做的事（跨页传题）：**

```ts
const draft = saveDraft({ jobTitle, jd, questions });   // sessionStorage + 2 小时过期时间
navigate("/practice", { state: draft });                // 带时间戳路由 state 立刻带到下一页
```

**草稿生命周期（`src/lib/draft.ts`）：**

| 时机 | 行为 |
|---|---|
| 点「开始答题 →」 | `saveDraft()` 同时清掉旧版 localStorage 残留、写 sessionStorage（含 `savedAt` / `expiresAt`） |
| 刷新 `/practice` | 路由 state 或 sessionStorage 恢复，两边都会校验 `expiresAt` |
| 超过 2 小时 | 自动清掉、当作没有草稿 → 显示空状态 |
| 保存到历史成功 | `clearDraft()` 消费掉草稿，答题页不再残留本次练习 |
| 点「去出题」页面加载 | `loadDraft()` 会清掉旧版 localStorage 的 `practice:draft` 残留 |

> **为什么不用 localStorage 永久存**：之前把草稿写 localStorage 且没有过期时间，会出现「出题页是空的、答题页还是上周的题」。现在 sessionStorage + 2 小时过期 + 保存后清空，三管齐下。

### 3.2 `PracticePage`（答题）

```
进入：useMemo(() => loadDraft(location.state)) — 路由 state 优先，其次 sessionStorage 草稿（2 小时过期）
无草稿：显示「还没有题目」+「去出题」链接
有草稿：
  逐题 textarea（id 形如 answer-0, answer-1…，label 是题号+题目）
  全部填完才可点「提交评分」（canSubmit）
  提交：submit 禁用 → "正在评分…" → scoreAnswers → 成功进结果态
结果态：
  总分大数字 + /100 + 总结
  逐题：题目、你的答案（灰底）、分数徽章、评语
  「保存到历史记录」→ savePractice({job_title, jd, result}) → 成功显示已保存 +「查看历史记录」
  「修改答案重新评分」→ 回到作答（保留答案）
```

### 3.3 `HistoryPage`（历史）

```
挂载后 useEffect → listPractices()
状态：loading(骨架) / error(红色) / ready
列表：每条卡片 = 序号「第 N 条」（按位置，删除后重排） + 岗位 + 时间 + 总分徽章 + 共几题 + 总结(截2行)
「查看详情」：aria-expanded 切换
     展示完整 JD、整体评价、逐题答案与评语、记录编号（数据库主键，删除后可能不连续）
「删除」：window.confirm 确认 → deletePractice(id) → 本地 records 过滤掉该条
空状态：虚线框「还没有练习记录」+「去出题」
```

---

## 4. 接口封装 `lib/api.ts`

```ts
const API_BASE = import.meta.env.VITE_API_BASE ?? "";   // 默认相对路径 /api

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try { response = await fetch(`${API_BASE}${path}`, init); }
  catch { throw new ApiError("无法连接后端服务…"); }

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    // ① 422：detail 是数组 → 翻译成 "字段：原因；字段：原因"
    // ② 其他错误：detail 是字符串（如 "练习记录不存在"）→ 直接当消息
    // ③ 否则：请求失败（HTTP 500）
    throw new ApiError(...);
  }
  if (response.status === 204) return undefined as T;   // 删除成功没有 body
  return (await response.json()) as T;
}
```

**为什么集中**：URL、header、错误格式只写一次；页面只管“调用函数 → 成功/失败”。

**为什么默认相对路径**：开发走 Vite 代理、生产走 nginx 代理 → 浏览器只访问一个源，无跨域；需要直连时用 `VITE_API_BASE=http://localhost:8000` 覆盖。

**导出的函数**：`generateQuestions` `scoreAnswers` `savePractice` `listPractices` `deletePractice` `listInterviews` `deleteInterview`（类型都导出，页面 import）。

---

## 5. Tailwind v4 与设计 token

```css
/* src/index.css */
@import "tailwindcss";

@theme {
  --font-sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif;
  --color-brand-50: #eff6ff; ... --color-brand-900: #1e3a8a;
}
```

- 用 `@theme` 定义的颜色生成 `bg-brand-600`、`text-brand-700`… 等类名
- **约定**：主色 `brand-*` 只用于主操作/焦点；文字用 `slate-900 / 700 / 600 / 500` 分级；错误 `red-*`；成功 `emerald-*`
- **对比度**：正文 ≥ 4.5:1；辅助文字用 `text-slate-500`（不要 `slate-400`，在白底约 2.8:1 不达标）
- 卡片：`rounded-lg border border-slate-200 bg-white shadow-sm`
- 焦点环：`focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2`

---

## 6. 无障碍与响应式（面试加分点）

| 做法 | 代码 |
|---|---|
| 每个输入有 label | `<label htmlFor="jd">…</label><textarea id="jd" />` |
| 结果区屏幕阅读器播报 | `<section aria-live="polite" aria-busy={isLoading}>` |
| 展开按钮语义 | `aria-expanded={expanded} aria-controls={panelId}` |
| 题目有序 | `<ol><li>`（不是 `<ul>`） |
| 错误提示 | `role="alert"`；保存成功 `role="status"` |
| 响应式 | `sm:` 断点（≥640px）按钮横排/全宽切换、`max-w-2xl` 限制行宽 |
| 表单语义 | `<form onSubmit>`，提交按钮 `type="submit"`（回车也能交） |

**为什么重要**：键盘可用、读屏可读、手机可用——也是“专业感”的来源。

---

## 7. 开发与构建命令

```bash
cd frontend
npm install            # 第一次
npm run dev            # 热更新开发服务器 :5173
npm run typecheck      # tsc --noEmit（只查类型不出文件）
npm run build          # 类型检查 + vite build → dist/
npm run preview        # 本地预览 dist（默认 :4173）
npm run e2e            # Playwright 测试（需要后端 :8000 已跑）
```

> Windows PowerShell：
> - 报 `npm.ps1 无法加载` → 用 `npm.cmd run dev`，或执行 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`
> - 必须在 `frontend/` 目录里执行（根目录没有 package.json）

---

## 8. 自己动手：加一个页面的步骤

1. `src/pages/NewPage.tsx` 写组件
2. `src/App.tsx` 加 `<Route path="new" element={<NewPage />} />`
3. `src/components/Layout.tsx` 的 `NAV_ITEMS` 加一条 `{ to: "/new", label: "新页", end: false }`
4. `npm run typecheck` → 浏览器看效果
5. （如果调新接口）`src/lib/api.ts` 加类型和函数

---

## 9. 注意事项

- `useEffect` 里异步加载要做“已取消”保护（本项目用 `let cancelled` + 清理函数），避免组件卸载后 setState
- 列表 `key` 用稳定的 `record.id` / `item.question`，不要用数组下标（内容会错位）
- `localStorage` / `sessionStorage` 在隐私模式可能抛异常 → **用 try/catch 包起来**
- 草稿不要永久存：本项目存 sessionStorage + 2 小时过期（`src/lib/draft.ts`），保存成功后 `clearDraft()`；路由 state 也要带时间戳并校验过期
- 别把后端返回的 HTML 直接 `dangerouslySetInnerHTML`（XSS）
- 改完代码记得 `npm run typecheck && npm run build` 验证
- 前端目前没有单元测试，质量靠 typecheck + build + Playwright E2E；后续可加 Vitest
