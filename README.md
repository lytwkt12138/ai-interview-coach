# AI 面试陪练平台

> 粘贴目标岗位的 JD，AI 生成针对性面试题，练完可以回看历史记录。
> 一个从零搭建、带容器化与 CI/CD 的全栈项目。

---

## 功能状态

| 功能 | 状态 |
|---|---|
| 粘贴 JD → AI 生成面试题 | ✅ 已完成 |
| 生成结果缓存（Redis，1 小时） | ✅ 已完成 |
| 历史记录列表 | ✅ 已完成 |
| 答题 → AI 评分 → 改进建议 | 🚧 开发中 |
| Playwright 端到端测试 | 🚧 计划中 |

---

## 技术栈

| 层 | 技术 |
|---|---|
| 后端 | Python 3.13 · FastAPI · Pydantic · SQLModel |
| 前端 | React 19 · TypeScript · Vite · Tailwind CSS v4 |
| 数据库 | PostgreSQL 16（主库） |
| 缓存 | Redis 7（Cache-Aside + TTL） |
| AI | DeepSeek（OpenAI 兼容协议，可换任意厂商） |
| 容器 | Docker · Docker Compose |
| 测试 | pytest · pytest-cov（覆盖率门禁 90%） |
| CI/CD | GitHub Actions（测试 → 构建 → 推送镜像到 GHCR） |

---

## 快速开始

```bash
git clone https://github.com/ttaotao12138/ai-interview-coach.git
cd ai-interview-coach

# 可选：配置真实 AI（不配则使用内置 Mock 数据）
cp .env.example .env

docker compose up -d --build
```

打开 **http://localhost:8080**

> 详细的两种启动方式（Docker / 本地开发）、端口说明、10 条排错，见
> **[docs/QUICKSTART.md](docs/QUICKSTART.md)**

---

## 架构

```
                     ┌──────────────────────────────┐
                     │  浏览器                        │
                     │  React + TS + Tailwind        │
                     └───────────────┬──────────────┘
                                     │ HTTP :8080
┌────────────────────────────────────▼─────────────────────────────┐
│ Docker 网络 ai-interview-coach_default                            │
│                                                                  │
│  ┌────────────────────────┐        ┌──────────────────────────┐  │
│  │ 容器 coach-web (nginx) │        │ 容器 coach-api (FastAPI)  │  │
│  │ 静态文件 + /api 反代   │───────►│ main → routers → services│  │
│  └────────────────────────┘        └───┬──────────────┬───────┘  │
│                                        │              │          │
│                         ┌──────────────▼──┐   ┌───────▼────────┐ │
│                         │ 容器 coach-db    │   │ 容器 coach-redis│ │
│                         │ PostgreSQL 16    │   │ 缓存 / TTL      │ │
│                         │ 卷 pgdata        │   │ 卷 redisdata    │ │
│                         └──────────────────┘   └────────────────┘ │
└──────────────────────────────────────┬───────────────────────────┘
                                       │ HTTPS
                                       ▼
                          ┌──────────────────────────┐
                          │ DeepSeek API（可换厂商）  │
                          └──────────────────────────┘
```

**关键设计：**

- 浏览器只访问 `8080` 一个源，`/api` 由 nginx 反向代理到后端 → **无跨域问题**
- 数据放命名卷，容器可随意重建，`down` 不会丢数据
- LLM 配置全部走环境变量；未配置时自动降级为 Mock，测试与 CI 不花钱
- 数据库、缓存都不对外暴露（生产模式下仅容器内网可达）

---

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 健康检查（供容器探针/负载均衡使用） |
| POST | `/api/ai/questions` | 根据岗位 + JD 生成面试题 |
| POST | `/api/interviews` | 创建一条练习记录 |
| GET | `/api/interviews` | 列出练习记录（新的在前） |
| GET | `/api/interviews/{id}` | 单条记录详情 |

交互式接口文档：**http://localhost:8080/docs**（由 nginx 代理到后端）

---

## 目录结构

```
ai-interview-coach/
├── app/                     后端
│   ├── main.py              入口：路由挂载、CORS、日志、启动建表
│   ├── db.py                引擎与会话依赖
│   ├── schemas.py           请求/响应契约（Pydantic）
│   ├── core/config.py       配置集中管理（环境变量）
│   ├── models/interview.py  数据库表定义（SQLModel）
│   ├── routers/             HTTP 层：ai、interviews
│   ├── services/ai.py       业务层：拼提示词、调 LLM、解析、缓存
│   └── cache.py             Redis 封装（含降级）
├── frontend/                前端
│   ├── src/pages/           出题页、答题页（建设中）、历史页
│   ├── src/components/      Layout（导航外壳）
│   ├── src/lib/api.ts       接口封装 + 错误翻译
│   ├── nginx.conf           SPA 回退 + /api 反代
│   └── Dockerfile           多阶段构建（node → nginx）
├── tests/                   pytest：单元 + 集成（独立测试库隔离）
├── docs/                    文档
├── .github/workflows/ci.yml CI 流水线
├── compose.yml              四个服务的编排
└── Dockerfile               后端镜像（pip 走国内镜像）
```

---

## 开发常用命令

```bash
# 起后端（开发模式）
docker compose up -d db redis api

# 起前端（热更新，端口 5173）
cd frontend && npm run dev

# 跑测试 + 覆盖率（在容器里跑，环境与 CI 一致）
docker exec coach-api python -m pytest --cov=app --cov-report=term-missing

# 只跑某类测试
docker exec coach-api python -m pytest tests/test_ai_parse.py -v

# 本地模拟 CI（需要 act）
act push -j test --action-offline-mode --pull=false

# 重建某个服务
docker compose up -d --build api
docker compose up -d --force-recreate api   # 改了挂载/环境变量
```

---

## 测试

- 28 个测试，覆盖率 **95%**（CI 门槛 90%）
- 测试使用**独立的 PostgreSQL 库**（`interview_coach_test`），通过 `dependency_overrides` 替换会话，不污染开发库
- 外部依赖（LLM、Redis）在测试中全部替换为假实现，**不花钱、不联网**

---

## 文档

| 文档 | 内容 |
|---|---|
| [docs/QUICKSTART.md](docs/QUICKSTART.md) | 新人启动指南（Docker / 本地两种方式 + 排错） |
| [docs/project-overview.md](docs/project-overview.md) | 项目总览：依赖关系、架构、学习路径 |
| [docs/knowledge-map.md](docs/knowledge-map.md) | 知识地图：每个技术点的"是什么/怎么用/为什么" |
| [docs/docker-notes.md](docs/docker-notes.md) | Docker 学习笔记与踩坑记录 |
| [docs/homework.md](docs/homework.md) | 每日作业与讲评 |
