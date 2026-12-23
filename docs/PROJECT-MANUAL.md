# AI 面试陪练平台 · 项目总手册

> 适合谁：刚接手这个项目的开发者、准备面试的你自己、想照着学的同学。
> 怎么用：先读第 1～3 章建立全局印象，之后按需跳到对应模块。
> 配套：每个模块还有一份更细的专题手册，在 `docs/modules/` 下（本手册末尾有索引）。

---

## 目录

1. 一分钟认识项目
2. 技术栈与选型
3. 目录地图
4. 快速开始
5. 后端（FastAPI）
6. 数据库 + Redis
7. 前端（React + TS + Tailwind）
8. AI 接入
9. 测试体系（pytest + Playwright）
10. Docker / Compose / Nginx
11. CI/CD（GitHub Actions）
12. Git 常用命令
13. 命令速查
14. 常见问题 FAQ
15. 面试话术
16. 学习路线

---

# 1. 一分钟认识项目

**这个项目是干什么的？**

一个"AI 面试陪练平台"：你粘贴一份招聘岗位的 JD，AI 会针对它生成面试题；你在线作答后，AI 逐题打分并给出改进建议；每次练习都会保存下来，可以回看历史。

**用户会经历的三个页面：**

```
出题页（/）          答题页（/practice）             历史页（/history）
填岗位+JD     →     逐题作答 → 提交评分      →    看练习记录
点生成题目           看总分/每题分/评语            展开逐题详情
开始答题                                             删除记录
```

**架构图（记住这张图）：**

```
 浏览器（React + TS + Tailwind）
        │  http://localhost:8080（只访问这一个地址）
        ▼
 ┌──────────────────────────────┐
 │ nginx 容器 coach-web          │  静态文件 + 把 /api 转发给后端
 └──────────────┬───────────────┘
                ▼
 ┌──────────────────────────────┐
 │ FastAPI 容器 coach-api        │  main → routers → services
 └──┬──────────────────┬────────┘
    │                  │
    ▼                  ▼
 PostgreSQL          Redis             DeepSeek（外部）
 coach-db            coach-redis       通过 HTTPS 调用
（练习数据/缓存）     （缓存/限流）
```

**最重要的一句话**：

> **`/api/ai/questions` 负责"出题"，`/api/ai/score` 负责"评分"，`/api/practices` 负责"存储历史"。三者分工明确，互不依赖。**

---

# 2. 技术栈与选型

| 层      | 技术                               | 为什么选它（面试可以讲）                       |
| ------ | -------------------------------- | ---------------------------------- |
| 后端语言   | Python 3.13                      | AI 生态最全                            |
| Web 框架 | FastAPI                          | 自动生成接口文档 `/docs`，基于类型自动校验          |
| 数据校验   | Pydantic                         | 请求/响应结构化 + 自动 422 拦截               |
| ORM    | SQLModel                         | 作者是 FastAPI 作者，表模型和 Pydantic 一家    |
| 数据库    | PostgreSQL 16                    | 主流、稳定、功能强（JSONB、事务、索引）             |
| 缓存     | Redis 7                          | 内存级读写；做缓存（TTL）和限流（INCR）            |
| LLM    | DeepSeek（OpenAI 兼容协议）            | 换厂商只改 `LLM_BASE_URL` 和 `LLM_MODEL` |
| 前端框架   | React 19 + TypeScript            | 主流、类型安全                            |
| 构建     | Vite 7                           | 秒级热更新                              |
| 样式     | Tailwind CSS v4                  | 类名即样式；`@theme` 集中管理颜色/字体           |
| 路由     | React Router 7                   | 多页面导航、URL 直达、刷新不 404               |
| 容器     | Docker + Compose                 | 一键启动四个服务                           |
| 测试     | pytest + pytest-cov + Playwright | 单元/集成/端到端全覆盖                       |
| CI/CD  | GitHub Actions + GHCR            | 推代码自动测、自动构建镜像                      |

---

# 3. 目录地图

```
ai-interview-coach/
├── app/                            ← 后端全部 Python 代码
│   ├── main.py                     ← 入口：建 app、挂路由、CORS、日志、启动建表
│   ├── db.py                       ← 数据库引擎 engine、会话依赖 get_session
│   ├── cache.py                    ← Redis 读写封装（JSON 序列化 + 失败降级）
│   ├── schemas.py                  ← 所有请求/响应的数据结构
│   ├── core/
│   │   ├── config.py               ← 配置（读 .env / 环境变量）
│   │   ├── exceptions.py           ← BusinessError（业务层异常）
│   │   └── rate_limit.py           ← 基于 Redis 的接口限流
│   ├── models/
│   │   ├── interview.py            ← interviews 表
│   │   └── practice.py             ← practices 表
│   ├── routers/                    ← HTTP 层（只做转发，不写业务）
│   │   ├── ai.py                   ← /api/ai/questions、/api/ai/score
│   │   ├── interviews.py           ← /api/interviews 增删查
│   │   └── practices.py            ← /api/practices 增删查
│   └── services/                   ← 业务层（纯逻辑，不依赖 HTTP）
│       ├── ai.py                   ← 出题：拼提示词、调 LLM、缓存
│       └── scoring.py              ← 评分：拼提示词、调 LLM、解析结果
│
├── frontend/                       ← 前端
│   ├── src/
│   │   ├── main.tsx                ← 挂载入口（BrowserRouter + App）
│   │   ├── App.tsx                 ← 路由表：/、/practice、/history
│   │   ├── index.css               ← Tailwind v4 引入 + 设计 token（@theme）
│   │   ├── components/Layout.tsx   ← 顶部导航 + 内容区 + 页脚
│   │   ├── pages/
│   │   │   ├── GeneratePage.tsx    ← 出题页
│   │   │   ├── PracticePage.tsx    ← 答题页（作答→评分→保存）
│   │   │   └── HistoryPage.tsx     ← 历史页（列表→展开详情→删除）
│   │   └── lib/api.ts              ← 所有接口封装 + 错误翻译
│   ├── e2e/                        ← Playwright 端到端测试
│   │   ├── practice-flow.spec.ts   ← 主流程 + 空状态
│   │   └── history.spec.ts         ← 历史详情展开与删除
│   ├── nginx.conf                  ← 生产环境 nginx 配置（反代 + SPA 回退）
│   ├── Dockerfile                  ← 多阶段构建（node 构建 → nginx 托管）
│   └── playwright.config.ts        ← Playwright 配置
│
├── tests/                          ← pytest 测试（在容器里跑）
│   ├── conftest.py                 ← fixtures：测试库、client、禁 LLM、禁限流
│   ├── test_smoke.py               ← 机制验证
│   ├── test_api.py                 ← /health、/
│   ├── test_interviews.py          ← interviews CRUD
│   ├── test_ai_api.py              ← 出题接口
│   ├── test_ai_parse.py            ← 模型输出解析
│   ├── test_ai_service.py          ← 出题业务
│   ├── test_cache.py               ← 缓存与降级
│   ├── test_score_api.py           ← 评分接口
│   ├── test_scoring_service.py     ← 评分业务（含假 OpenAI 覆盖真实路径）
│   ├── test_practices_api.py       ← 练习记录 CRUD
│   └── test_rate_limit.py          ← 限流（放行/429/Redis 挂）
│
├── docs/                           ← 全部文档
├── .github/workflows/ci.yml        ← CI 流水线
├── compose.yml                     ← 四服务编排：db / redis / api / frontend
├── Dockerfile                      ← 后端镜像（pip 走清华镜像）
├── .env.example                    ← 环境变量模板（复制成 .env 用）
└── README.md
```

**新人先读 5 个文件：**
`app/main.py` → `app/routers/ai.py` → `app/services/ai.py` → `frontend/src/pages/GeneratePage.tsx` → `frontend/src/lib/api.ts`

---

# 4. 快速开始

完整步骤见 `docs/QUICKSTART.md`。这里给最短路径：

```bash
git clone https://github.com/ttaotao12138/ai-interview-coach.git
cd ai-interview-coach
cp .env.example .env        # 可选，不配也能跑（走 Mock）
docker compose up -d --build
```

打开 http://localhost:8080 。

```bash
docker compose ps                 # 看状态
docker compose logs -f api        # 看后端日志
docker compose down               # 停止（数据保留）
docker compose down -v            # ⚠️ 停止并清空数据
```

---

# 5. 后端（FastAPI）

## 5.1 分层：每个文件只做一件事

```
main.py            组装：建 app、挂路由、中间件
  └─ routers/      HTTP 层：解析参数、调用 service、返回响应
       └─ services/   业务层：拼提示词、调 LLM、解析、缓存
            └─ models/    数据表定义
            └─ schemas.py 数据结构定义
            └─ core/      配置、异常、限流
  └─ db.py        数据库连接
```

**规则：只能单向依赖（上层可以 import 下层，下层不 import 上层）。**
`routers` 不能写业务；`services` 不能 import `HTTPException`（它不认识 HTTP）。

## 5.2 一次出题请求的完整旅程（例子）

`POST /api/ai/questions`，请求体：

```json
{"job_title": "AI 全栈开发", "jd": "负责大模型应用的后端开发与前端联调，熟悉 FastAPI 与 Docker。", "count": 3}
```

```
① 浏览器 POST /api/ai/questions
② FastAPI 进入依赖：rate_limit_for("questions")  → Redis INCR rate:questions:<IP>
     （超 60/分钟 → 429；Redis 挂了 → 放行）
③ Pydantic 校验 QuestionRequest
     不合法（比如 jd < 10 字）→ 直接 422，业务函数根本不执行
④ routers/ai.py 调 services/ai.generate_questions()
⑤ services/ai.py：
      q = make_cache_key(job_title, jd, count)   # 内容指纹
      cache_get(q) → 命中就直接返回（约 0.01 秒）
      未命中 → 拼提示词 → OpenAI SDK 调 DeepSeek
              → _parse_questions() 解析 JSON
              → cache_set(q, questions, ttl=3600)   # 写回缓存
⑥ 返回 {"questions": [...]}
```

## 5.3 关键机制

| 机制                | 代码位置                            | 一句话解释                                        |
| ----------------- | ------------------------------- | -------------------------------------------- |
| **Pydantic 校验**   | `schemas.py`                    | 字段类型/长度不合格自动 422                             |
| **依赖注入 Depends**  | `routers/*.py`                  | 请求前自动准备 session、限流检查                         |
| **lifespan**      | `main.py`                       | 启动时 `init_db()` 建表                           |
| **CORS**          | `main.py`                       | 允许 5173 的浏览器跨域直连（开发期用；生产走 nginx 反代同源）        |
| **日志**            | `main.py` `logging.basicConfig` | 让 `logger.info` 可见（默认会被丢弃）                   |
| **BusinessError** | `core/exceptions.py`            | 业务异常；路由层转成 HTTP 502                          |
| **限流**            | `core/rate_limit.py`            | Redis INCR+EXPIRE；超限 429 + `Retry-After: 60` |
| **配置**            | `core/config.py`                | pydantic-settings 读 `.env`/环境变量              |

## 5.4 怎么加一个新接口（练习）

1. `schemas.py` 加请求/响应模型
2. `services/` 写纯函数业务
3. `routers/` 加 `@router.xxx`，调用 service，捕获 `BusinessError`
4. `main.py` 确保 router 已挂载（新 router 要 `include_router`）
5. `tests/` 加接口测试；跑 `pytest`

---

# 6. 数据库 + Redis

## 6.1 两张表

**`interviews`**（面试记录）：`id / job_title / jd / resume_summary / created_at`

**`practices`**（一次完整练习）：`id / job_title / jd / items(JSON) / total_score / summary / created_at`

`items` 是 JSON 数组，每项 `{question, answer, score, comment}`。

```python
class Practice(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    job_title: str = Field(index=True, max_length=100)
    jd: str
    items: list[dict[str, Any]] = Field(sa_column=Column(JSON))
    total_score: int = Field(default=0, ge=0, le=100)
    summary: str = ""
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
```

**ORM 标准三连（创建时）：**

```python
session.add(record)      # 登记
session.commit()         # 真正写库
session.refresh(record)  # 回读数据库生成的 id / created_at
```

## 6.2 测试库隔离（重点）

- 开发库 `interview_coach`，测试库 `interview_coach_test`
- `tests/conftest.py` 自己建一个 `test_engine` 连测试库
- `app.dependency_overrides[get_session] = get_test_session`：把生产会话换成测试会话
- 每个测试前 `TRUNCATE TABLE interviews, practices RESTART IDENTITY CASCADE`

## 6.3 Redis：两处用法

### ① 缓存（Cache-Aside）

```python
cached = cache_get(key)      # 读缓存；失败返回 None（不抛异常）
if cached is None:
    result = 调 LLM...
    cache_set(key, result, ttl=3600)
```

- key = `ai:questions:` + sha256(岗位|JD|数量)[:16]
- **只缓存成功结果**；Mock 模式不缓存（否则测试之间串数据）
- Redis 挂了 → 当作未命中，重新调 LLM（仅变慢，不报错）

### ② 限流（固定窗口）

```python
current = redis.incr(f"rate:{scope}:{ip}")
if current == 1:
    redis.expire(key, 60)
if current > 60:
    raise HTTPException(429, headers={"Retry-After": "60"})
```

- `incr` 原子计数；第一次设置 60 秒过期 = 固定 1 分钟窗口
- 按接口独立计数：`rate:questions:...` 与 `rate:score:...` 分开
- Redis 不可用 → 放行（fail-open）

## 6.4 注意事项

- 本项目用 `SQLModel.metadata.create_all()`，**不会修改已存在的表**。改表结构要么手写 SQL，要么引入 Alembic 迁移
- 没有迁移工具时**改动已有列有丢数据风险**；新增表没问题（`create_all` 只建缺的表）
- `practices.items` 用 JSON 列；将来要按题/分查询，应拆成子表

---

# 7. 前端（React + TS + Tailwind）

## 7.1 三个页面 + 路由

```
/           GeneratePage 出题
/practice   PracticePage 答题（无草稿时显示空状态）
/history    HistoryPage  历史（/api/practices）
```

`src/App.tsx` 是路由表；`Layout.tsx` 是所有页面共用的外壳（导航 + 内容区 + 页脚，`<Outlet />` 渲染子页面）。

## 7.2 跨页传题（出题页 → 答题页）

```ts
// GeneratePage 点「开始答题」
const draft = saveDraft({ jobTitle, jd, questions });   // sessionStorage + 2 小时过期时间
navigate("/practice", { state: draft });
```

```ts
// PracticePage
useMemo(() => loadDraft(location.state), [location.state])
// loadDraft：先用路由 state，没有就回退读 sessionStorage；过期/非法一律当作没有
```

**为什么这样**：路由 state 切页就有、但不耐刷新；sessionStorage 能扛刷新且关标签页即清。两者都带 `expiresAt` 时间戳（2 小时），过期自动清理；旧版本写进 localStorage 的残留也会在加载时被清掉。保存成功后调用 `clearDraft()` 消费掉草稿 —— 避免「出题页是空的、答题页却还显示上次的题」。

## 7.3 所有接口调用集中在 `lib/api.ts`

- `request<T>()`：统一 fetch、统一错误解析（422 的 detail 数组 → 人话；404 的字符串 detail；204 无内容）
- 导出：`generateQuestions / scoreAnswers / savePractice / listPractices / deletePractice / listInterviews / deleteInterview`
- 后端地址默认相对路径 `/api`：开发期 Vite 代理 → 8000；生产 nginx 代理 → api:8000

## 7.4 样式：Tailwind v4 + `@theme`

```css
@theme {
  --color-brand-600: #2563eb;    /* 主色只在这里定义 */
}
```
组件里写 `bg-brand-600`、`text-slate-900`、`rounded-lg`……

**约定**：颜色只用 slate（中性）/ brand（主色）/ 语义色（red 错误、emerald 成功）；正文对比度 ≥ 4.5:1；辅助文字 `text-slate-500`（不要用 400，太浅）。

## 7.5 四种状态都做了

所有异步页面都有：**loading（骨架） / error（红色提示 + role="alert"） / empty（虚线框 + 下一步指引） / success**。

## 7.6 无障碍与响应式（面试加分）

- 表单控件都有 `<label htmlFor>`，点标签能聚焦输入框
- 结果区 `aria-live="polite"`、`aria-busy`；展开按钮 `aria-expanded` + `aria-controls`
- 按钮用 `focus-visible:ring` 显示键盘焦点
- 响应式：`sm:` 断点（640px）以上单列/横排，以下全宽
- 题目列表用 `<ol>`（有序），不是 `<ul>`

---

# 8. AI 接入

## 8.1 配置三项，缺一即 Mock

```
LLM_API_KEY=sk-...
LLM_BASE_URL=https://api.deepseek.com
LLM_MODEL=deepseek-flash
```

`settings.llm_enabled` = 三项都非空。缺任何一个 → 自动走 Mock。

## 8.2 出题（`services/ai.py`）

1. `make_cache_key` 查缓存
2. 拼提示词：岗位 + JD + 数量；system 要求"只输出 JSON"
3. `OpenAI(api_key, base_url, timeout=30).chat.completions.create(...)`
4. `_parse_questions`：JSON 解析 → 失败兜底逐行解析 → 过滤 ``` 标记

## 8.3 评分（`services/scoring.py`）

- 输入 `items: [{question, answer}]`
- 提示词要求 JSON：`{total_score, summary, items: [{score, comment}]}`
- 解析后校验：
  - `items` 数量必须与输入一致（不一致 → BusinessError）
  - 分数 `_clamp_score` 钳到 0~100；缺失 total 用平均分
  - 题目原文**用输入的回填**，不信任模型返回的题目
- 异常 → `BusinessError("AI 服务暂时不可用：...")` → 路由 502

## 8.4 Mock 规则（确定性）

- 出题：测试岗返回"测试类"题目，其他返回通用题目
- 评分：`score = min(100, 40 + len(answer.strip()) // 5)`，总分取平均
- 目的：测试/CI 不花钱、不联网、结果可断言

## 8.5 换模型 / 换厂商

只改 `.env` 三项：`LLM_BASE_URL / LLM_MODEL / LLM_API_KEY`，重启 api 即可。**代码一行不改**。

---

# 9. 测试体系

## 9.1 分层

```
单元测试（纯函数/服务）    test_ai_parse / test_ai_service / test_cache / test_scoring_service
集成测试（接口+真数据库）  test_interviews / test_ai_api / test_score_api / test_practices_api / test_rate_limit / test_api
端到端（浏览器）          frontend/e2e/practice-flow.spec.ts、history.spec.ts
```

## 9.2 pytest 的 `conftest.py` 做了什么

| fixture                        | 作用                                                  |
| ------------------------------ | --------------------------------------------------- |
| `create_tables` (session)      | 测试开始建表，结束删表                                         |
| `clean_tables` (autouse)       | 每个测试前 TRUNCATE 两张表 + RESET IDENTITY                 |
| `client`                       | TestClient(app)，并把 `get_session` 覆盖成测试库会话；结束后 clear |
| `disable_real_llm` (autouse)   | 把 `settings.llm_api_key` 置空 → 强制 Mock               |
| `disable_rate_limit` (autouse) | 关闭限流（限流测试自己打开）                                      |

## 9.3 Mock 技巧（重点）

| 要替换的东西     | 怎么打                                                          | 示例                |
| ---------- | ------------------------------------------------------------ | ----------------- |
| LLM 配置     | `monkeypatch.setattr(settings, "llm_api_key", "")`           | 禁用真实调用            |
| OpenAI 客户端 | `monkeypatch.setattr(scoring, "OpenAI", fake)`               | 假客户返回固定 JSON      |
| Redis 客户端  | `monkeypatch.setattr(cache, "_client", lambda: fake)`        | 假 Redis / 坏 Redis |
| 限流 Redis   | `monkeypatch.setattr(rate_limit, "get_redis", lambda: fake)` | 测试 429            |

**`monkeypatch` 自动还原**——测试结束无论成败都会恢复原值。

## 9.4 覆盖率

- 上次结果：**61 passed，95.6%**
- 读法：`Stmts` 可执行语句数、`Miss` 没执行、`Cover` 百分比、`Missing` 具体行号
- CI 门禁：`--cov-fail-under=90`

## 9.5 Playwright E2E

```bash
cd frontend
npx playwright install chromium    # 第一次（国内加 PLAYWRIGHT_DOWNLOAD_HOST 镜像）
npm run e2e                        # 需要后端 127.0.0.1:8000 已运行
```

配置在 `frontend/playwright.config.ts`：`webServer` 自动启动 `npm run dev`；baseURL 5173。

**五条用例**：
1. 主流程：出题→开始答题→刷新（sessionStorage 恢复）→未答完按钮禁用→作答→评分→保存→历史→展开→删除（并验证保存后草稿被清空）
2. 答题页空状态（无草稿时显示"还没有题目"+"去出题"）
3. 过期草稿不显示，且旧版 localStorage 残留会被清理
4. 历史页：接口造一条记录→页面展开看评语→删除消失
5. 历史页：列表按位置显示“第 N 条”，展开详情显示数据库编号 `#id`

---

# 10. Docker / Compose / Nginx

## 10.1 四个服务

| 服务          | 镜像/构建                     | 端口        | 卷           | 健康检查           |
| ----------- | ------------------------- | --------- | ----------- | -------------- |
| coach-db    | postgres:16-alpine        | 5432:5432 | pgdata      | pg_isready     |
| coach-redis | redis:7-alpine            | 6379:6379 | redisdata   | redis-cli ping |
| coach-api   | `build: .`（后端 Dockerfile） | 8000:8000 | 源码挂载（开发热重载） | HTTP /health   |
| coach-web   | `build: ./frontend`       | 8080:80   | —           | —              |

**依赖关系**：`api` 依赖 `db`（`condition: service_healthy`）；`frontend` 依赖 `api`（healthy）；**`api` 不依赖 redis**（缓存挂了要能继续跑）。

## 10.2 后端 Dockerfile 要点

```dockerfile
ARG PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple
COPY requirements.txt .
RUN pip install -r requirements.txt --index-url ${PIP_INDEX_URL} ...
COPY . .
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```
- **先 COPY requirements 再 COPY 代码** → 改代码时 pip 层命中缓存（秒级重建）
- pip 走清华镜像，可用 `--build-arg` 切回官方源

## 10.3 前端 Dockerfile：多阶段构建

阶段 1（node:22-alpine）：`npm ci` → `npm run build` 得到 `dist/`
阶段 2（nginx:1.27-alpine）：只拷 `dist/` 和 `nginx.conf`

**好处**：最终镜像不含 node_modules / 源码（更小更安全）。

## 10.4 nginx 配置要点

- `try_files $uri $uri/ /index.html;` → SPA 路由刷新 `/history` 不 404
- `location /api/ { proxy_pass http://api:8000; }` → 同源反代，浏览器无跨域
- `/docs`、`/openapi.json`、`/health` 也代理到后端

## 10.5 常见排错

| 现象                | 原因          | 解决                                          |
| ----------------- | ----------- | ------------------------------------------- |
| api unhealthy     | 启动时 DB 还没就绪 | `docker compose up -d --force-recreate api` |
| 5432 冲突           | 本地已有 PG     | 停掉或改宿主端口                                    |
| 8080 冲突           | 其他程序占用      | 改 `frontend.ports` 左侧                       |
| 改了代码没生效（生产）       | 镜像没重建       | `docker compose up -d --build`              |
| 改了 compose/env    | 容器没重建       | `--force-recreate`                          |
| 找不到 npm / edge 之类 | 沙箱/平台差异     | 用支持的终端/浏览器                                  |

---

# 11. CI/CD（GitHub Actions）

## 11.1 四个 job

| job        | 触发                          | 做什么                                                             |
| ---------- | --------------------------- | --------------------------------------------------------------- |
| `test`     | push main / PR / 手动         | 起临时 PG（服务容器）→ 装 Python → pytest + 覆盖率（≥90%）                     |
| `frontend` | 同上                          | Node 22 → npm ci → typecheck → build                            |
| `e2e`      | needs [test, frontend]      | 起临时 PG → 启动后端（无 key → Mock）→ npm ci → Chromium → Playwright 5 条 |
| `build`    | needs [test, frontend, e2e] | 构建并推送后端镜像 + 前端镜像到 GHCR（`:${{ github.sha }}` 和 `:latest`）        |

**permissions**：全局只读；build job 额外 `packages: write` 推镜像。
**触发**：`on: push [main], pull_request, workflow_dispatch`（可手动点 Run workflow）。
**缓存**：setup-python 的 `cache: pip`；setup-node 的 `cache: npm`；Docker 层缓存 `type=gha`。

## 11.2 本地模拟：act

```powershell
# 需要 Docker Desktop 运行；本机也装了 act（见 tools/）
$env:DOCKER_HOST = "npipe:////./pipe/dockerDesktopLinuxEngine"
D:\second_project\tools\act\act.exe push -j test --action-offline-mode --pull=false
```

**踩过的坑**：
- act 缓存目录权限 → 改 `--action-cache-path` 到可写目录
- 服务容器要 5432 但本地 db 占了 → CI 改 `15432:5432`
- 55432 落在 Windows 保留端口段 → 换 15432
- 沙箱环境下 act 访问 Docker 管道被拒 → 在系统会话/普通终端跑

---

# 12. Git 常用命令

```bash
git status                          # 看有什么没提交
git add -A                          # 全部进暂存区
git commit -m "feat: 说明"          # 提交
git push                            # 推到 GitHub
git log --oneline -n 5              # 最近 5 条提交
git diff                             # 工作区 vs 暂存区
git diff --staged                    # 暂存区 vs 最新提交
git restore <file>                   # 丢弃工作区改动
git restore --staged <file>          # 退出暂存区
git switch -c day3-e2e               # 新建分支并切换
git switch main                      # 切回主线
git merge day3-e2e                   # 合并分支
git remote -v                        # 看远程
```

**提交信息规范**：`feat:` 新功能、`fix:` 修复、`docs:` 文档、`test:` 测试、`ci:` 流水线、`refactor:` 重构、`chore:` 杂项。

---

# 13. 命令速查

```powershell
# 后端测试
docker exec coach-api python -m pytest -q
docker exec coach-api python -m pytest --cov=app --cov-report=term-missing
docker exec coach-api python -m pytest tests/test_rate_limit.py -v

# 前端
cd frontend
npm run typecheck
npm run build
npm run dev
npm run e2e

# Docker
docker compose up -d --build
docker compose ps
docker compose logs -f api
docker compose up -d --force-recreate api
docker compose down
docker compose down -v

# 进容器
docker exec -it coach-api bash
docker exec -it coach-db psql -U coach -d interview_coach
docker exec -it coach-redis redis-cli

# 清空 Redis 限流/缓存（调试用）
docker exec coach-redis redis-cli FLUSHDB

# 看接口文档
# http://localhost:8080/docs 或 http://localhost:8000/docs
```

---

# 14. 常见问题 FAQ

**Q：为什么页面出题/评分很快、内容是固定几句话？**
A：没有配 LLM 密钥，走了 Mock 降级。配 `.env` 三项后 `docker compose restart api`。

**Q：429 是什么？**
A：触发限流。默认每 IP 每分钟 60 次（按 `questions` / `score` 两个接口分别计数）。等一分钟，或调 `.env` 的 `RATE_LIMIT_PER_MINUTE`。

**Q：为什么刷新 /history 不 404？**
A：nginx 的 `try_files` 回退到 `index.html`；开发模式下由 Vite 自带回退。

**Q：为什么测试不会污染我数据库里的记录？**
A：`conftest.py` 的测试引擎连 `interview_coach_test`，且 `dependency_overrides` 把会话换成了测试库；每次测试前还会 truncate。

**Q：改了表结构为什么不生效？**
A：`create_all()` 只建新表，不改已有表。需要手写 ALTER 或引入 Alembic。

**Q：__pycache__、node_modules、.env 会不会被提交？**
A：不会，`.gitignore` 已忽略；`.dockerignore` 也挡住了它们进镜像。

**Q：前端为什么没有 CORS 问题？**
A：浏览器只访问一个源（5173 或 8080），`/api` 由 Vite / nginx 代理到 8000。后端仍保留 CORS 配置，供直连时用。

**Q：act 跑不了？**
A：看具体报错——通常是 Docker 管道权限/端口占用/网络；详见 `docs/modules/06-ci-cd.md`。

---

# 15. 面试话术（可直接背）

**① 讲架构（1 分钟）**
> "这是一个 AI 面试陪练平台：React + TS 前端，FastAPI 后端，PostgreSQL 存练习记录，Redis 做缓存和限流，外部调 DeepSeek。四个服务用 Docker Compose 编排，浏览器只访问 8080 一个入口，nginx 把 /api 反代到后端，所以没有跨域问题。"

**② 讲一个难点（缓存 + 降级）**
> "出题要调大模型，3 秒左右还花钱。我做了 Cache-Aside 缓存：以岗位+JD+数量的 sha256 前 16 位做 key，TTL 1 小时；命中直接返回，实测 2.9 秒 → 0.013 秒。关键设计是降级：没配 LLM key 走确定性 Mock，Redis 挂了就跳过缓存、限流放行（fail-open）。所以测试和 CI 不花钱不联网，主流程不因外部依赖挂掉。"

**③ 讲测试（分层与隔离）**
> "测试分三层：pytest 单元测解析/评分/Mock 逻辑；集成测试走 HTTP + 真实测试库，用 dependency_overrides 把生产会话换成测试库会话，每个测试前 TRUNCATE 并重置自增，开发库纹丝不动；E2E 用 Playwright 跑完整主流程（出题→答题→评分→保存→历史→删除）。覆盖率 96%，CI 设了 90% 门禁。"

**④ 讲 CI/CD**
> "GitHub Actions 四个 job：test（服务容器临时 PG + pytest + 覆盖率门禁）、frontend（typecheck + build）、e2e（起后端 + Chromium 跑 Playwright）、build（needs 前面全过，构建并推后端/前端镜像到 GHCR，用 commit sha 打 tag 保证可追溯，配 Docker 层缓存）。本地用 act 验证过整条流水线。"

**⑤ 讲踩过的坑**
> "Windows 的 Hyper-V 保留端口段让 55432 绑不上，用 netsh 查 excludedportrange 后换 15432；PowerShell 5.1 读写 UTF-8 中文文件要注意编码；Docker 镜像加速器要实测 manifest 200 不能只看 /v2/ 返回 401。"

---

# 16. 学习路线（小白怎么用这个项目学）

```
第 1 步  跑起来：照 QUICKSTART 用 Docker 启动（30 分钟）
第 2 步  看懂后端一条链路：main.py → routers/ai.py → services/ai.py（1 小时）
第 3 步  看懂数据库与缓存：models/practice.py、cache.py、core/rate_limit.py（1 小时）
第 4 步  看懂前端一条链路：App.tsx → PracticePage.tsx → lib/api.ts（1 小时）
第 5 步  自己改一个功能：比如给历史页加搜索/给评分加维度（2 小时）
第 6 步  跑测试、改测试：pytest 全量 → 给新功能写 1 个测试（1 小时）
第 7 步  跑 E2E、看 CI：Playwright；读 `.github/workflows/ci.yml`（1 小时）
第 8 步  部署：读 docs/modules/07-deploy.md，在云服务器上走一遍（2 小时）
```

**每步的验收标准**：能不看代码把这一步的流程讲出来，并能在终端敲出对应命令。

---

## 文档索引

| 文件 | 内容 |
|---|---|
| `docs/QUICKSTART.md` | 启动与排错 |
| `docs/modules/01-backend.md` | 后端专题 |
| `docs/modules/02-database-redis.md` | 数据库 + Redis 专题 |
| `docs/modules/03-frontend.md` | 前端专题 |
| `docs/modules/04-testing.md` | 测试专题 |
| `docs/modules/05-docker.md` | Docker 专题 |
| `docs/modules/06-ci-cd.md` | CI/CD 专题 |
| `docs/modules/07-deploy.md` | 部署指南（百度云） |
