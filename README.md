# AI 面试陪练平台

> 粘贴目标岗位的 JD，AI 生成针对性面试题；在线作答后 AI 逐题评分并给出改进建议；每次练习都可以回看。
> 一个从零搭建、带容器化、自动化测试与 CI/CD 的全栈项目。

---

## 功能

| 功能 | 状态 |
|---|---|
| 粘贴 JD → AI 生成面试题（Redis 缓存 1 小时） | ✅ |
| 在线逐题作答 → AI 评分（总分 + 每题分 + 评语） | ✅ |
| 保存练习到历史记录、展开详情、删除 | ✅ |
| AI 接口限流（Redis 计数，429 + `Retry-After`） | ✅ |
| pytest 单元/集成测试（61 个，覆盖率 95.6%） | ✅ |
| Playwright 端到端测试（5 条） | ✅ |
| GitHub Actions：测试 → 前端构建 → E2E → 镜像推送 GHCR | ✅ |

**页面**（顶部导航切换）：

| 地址 | 页面 | 功能 |
|---|---|---|
| `/` | 出题 | 填岗位 + JD → 生成题目 → 开始答题 |
| `/practice` | 答题 | 逐题作答 → 提交评分 → 展示结果 → 保存 |
| `/history` | 历史 | 练习列表、展开逐题详情、删除 |

---

## 技术栈

| 层 | 技术 |
|---|---|
| 后端 | Python 3.13 · FastAPI · Pydantic · SQLModel |
| 前端 | React 19 · TypeScript · Vite 7 · Tailwind CSS v4 · React Router 7 |
| 数据库 | PostgreSQL 16（主库） |
| 缓存 / 限流 | Redis 7（Cache-Aside + TTL · INCR+EXPIRE 固定窗口） |
| AI | DeepSeek（OpenAI 兼容协议；未配置时自动 Mock） |
| 容器 | Docker · Docker Compose |
| 测试 | pytest · pytest-cov · Playwright |
| CI/CD | GitHub Actions（4 job：test / frontend / e2e / build） |

---

## 快速开始

```bash
git clone https://github.com/ttaotao12138/ai-interview-coach.git
cd ai-interview-coach

# 可选：配置真实 AI（不配则自动走内置 Mock，全流程仍可用）
cp .env.example .env

docker compose up -d --build
```

打开 **http://localhost:8080**

> 两种启动方式（Docker / 本地开发）、端口说明、排错表，见 **[docs/QUICKSTART.md](docs/QUICKSTART.md)**。
> 部署到云服务器见 **[docs/modules/07-deploy.md](docs/modules/07-deploy.md)**。

---

## 架构

```
                    ┌──────────────────────────────────────┐
                    │ 浏览器：React + TS + Tailwind         │
                    └─────────────────┬────────────────────┘
                                      │ HTTP :8080（同源）
┌─────────────────────────────────────▼─────────────────────────────────┐
│ Docker 网络 ai-interview-coach_default                                 │
│                                                                       │
│  ┌──────────────────────────┐       ┌───────────────────────────────┐  │
│  │ coach-web (nginx)         │──────►│ coach-api (FastAPI)           │  │
│  │ 静态文件；/api、/docs 反代 │       │ main → routers → services     │  │
│  └──────────────────────────┘       └───┬──────────────────┬────────┘  │
│                                         │                  │           │
│                       ┌─────────────────▼──┐        ┌──────▼─────────┐ │
│                       │ coach-db (PostgreSQL)│        │ coach-redis     │ │
│                       │ 卷 pgdata            │        │ 缓存/限流/卷     │ │
│                       └──────────────────────┘        └────────────────┘ │
└──────────────────────────────────────────────┬────────────────────────┘
                                               │ HTTPS（OpenAI 兼容协议）
                                               ▼
                                  ┌────────────────────────┐
                                  │ DeepSeek（可换任意厂商） │
                                  └────────────────────────┘
```

**关键设计：**

- 浏览器只访问 `8080` 一个源，`/api` 由 nginx 反向代理到后端 → 开发期用 Vite 代理，同样无跨域
- 业务层（`services/`）不依赖 HTTP：异常翻译成 `BusinessError`，由路由层转成 HTTP 状态码
- 外部依赖全部可替换：LLM 没配 key → Mock；Redis 挂了 → 缓存跳过 / 限流放行（fail-open）
- 数据放命名卷，容器可随意重建；`down` 不丢数据，`down -v` 才清空
- 测试与开发库物理隔离：独立 `interview_coach_test` 库 + `dependency_overrides`

---

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 健康检查 |
| POST | `/api/ai/questions` | 生成面试题（限流 60 次/分钟/IP） |
| POST | `/api/ai/score` | 逐题评分（限流 60 次/分钟/IP） |
| POST | `/api/interviews` | 创建面试记录 |
| GET | `/api/interviews` | 记录列表 |
| GET | `/api/interviews/{id}` | 记录详情 |
| DELETE | `/api/interviews/{id}` | 删除记录 |
| POST | `/api/practices` | 保存一次练习（题/答/评分） |
| GET | `/api/practices` | 练习列表（新的在前） |
| GET | `/api/practices/{id}` | 练习详情 |
| DELETE | `/api/practices/{id}` | 删除练习 |

交互式接口文档：**http://localhost:8080/docs**

---

## 目录结构

```
ai-interview-coach/
├── app/                         后端
│   ├── main.py                  入口：路由挂载、CORS、日志、lifespan 建表
│   ├── db.py                    引擎与会话依赖
│   ├── cache.py                 Redis 封装（JSON 序列化 + 降级）
│   ├── schemas.py               请求/响应契约（Pydantic）
│   ├── core/                    配置、异常、限流
│   ├── models/                  Interview / Practice 表
│   ├── routers/                 ai / interviews / practices
│   └── services/                ai（出题+缓存）、scoring（评分）
├── frontend/                    前端
│   ├── src/pages/               出题 / 答题 / 历史
│   ├── src/components/Layout.tsx 顶部导航外壳
│   ├── src/lib/api.ts           接口封装 + 错误翻译
│   ├── src/index.css            Tailwind v4 + 设计 token（@theme）
│   ├── e2e/                     Playwright 端到端测试
│   ├── nginx.conf               SPA 回退 + /api、/docs 反代
│   └── Dockerfile               多阶段构建（node → nginx）
├── tests/                       pytest（单元 + 集成）
├── docs/                        文档（见下）
├── .github/workflows/ci.yml     CI 流水线（4 job）
├── compose.yml                  四服务编排
├── Dockerfile                   后端镜像（pip 走清华镜像）
└── README.md
```

---

## 测试

```bash
# 后端测试 + 覆盖率（在容器里跑，环境与 CI 一致）
docker exec coach-api python -m pytest --cov=app --cov-report=term-missing

# 前端类型检查 + 构建
cd frontend && npm run typecheck && npm run build

# Playwright E2E（需要后端 :8000 和前端 :5173 已启动；本地用 Chromium）
cd frontend && npm run e2e
```

- **61 个 pytest 用例**：单元（解析/评分/Mock/限流逻辑）+ 集成（路由 + 真实测试库）
- **覆盖率 95.6%**（CI 门禁 90%）
- **5 条 Playwright E2E**：完整主流程（出题→答题→评分→保存→历史→删除）、答题页空状态、过期草稿清理、历史详情/删除、列表序号与数据库编号
- 测试中 LLM 与 Redis 全部替换为假实现：**不花钱、不联网、结果确定**

> 若本地未装 Playwright 浏览器，用镜像下载：
> `PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright npx playwright install chromium`

---

## 开发常用命令

```bash
# 起后端（开发模式）
docker compose up -d db redis api

# 起前端（热更新，端口 5173）
cd frontend && npm run dev

# 重建某个服务
docker compose up -d --build api
docker compose up -d --force-recreate api   # 改了挂载/环境变量

# 本地模拟 CI（需要 act，详见 docs/modules/06-ci-cd.md）
act push -j test --action-offline-mode --pull=false
```

---

## 文档

| 文档 | 内容 |
|---|---|
| [docs/PROJECT-MANUAL.md](docs/PROJECT-MANUAL.md) | **项目总手册**：架构、模块地图、命令速查、面试话术、学习路线 |
| [docs/QUICKSTART.md](docs/QUICKSTART.md) | 新人启动指南（Docker / 本地开发 + 排错） |
| [docs/modules/01-backend.md](docs/modules/01-backend.md) | 后端：FastAPI / Pydantic / 依赖注入 / LLM / 限流 |
| [docs/modules/02-database-redis.md](docs/modules/02-database-redis.md) | 数据库 + Redis：建模、事务、缓存、限流原理 |
| [docs/modules/03-frontend.md](docs/modules/03-frontend.md) | 前端：React / TS / 路由 / 状态 / Tailwind / 无障碍 |
| [docs/modules/04-testing.md](docs/modules/04-testing.md) | 测试：pytest 分层、Mock、覆盖率、Playwright E2E |
| [docs/modules/05-docker.md](docs/modules/05-docker.md) | Docker：镜像、层缓存、compose、nginx 反代、排错 |
| [docs/modules/06-ci-cd.md](docs/modules/06-ci-cd.md) | CI/CD：GitHub Actions 工作流、act 本地运行、GHCR |
| [docs/modules/07-deploy.md](docs/modules/07-deploy.md) | 百度云部署指南（手动部署 + 注意事项） |
| [docs/knowledge-map.md](docs/knowledge-map.md) | 学习阶段知识地图（历史笔记） |
| [docs/docker-notes.md](docs/docker-notes.md) | Docker 学习笔记 |
| [docs/homework.md](docs/homework.md) | 每日作业与讲评 |
