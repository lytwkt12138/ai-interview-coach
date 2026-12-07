# 项目总览（截至 2026-12-07）

> 项目：AI 面试陪练平台（`ai-interview-coach`）
> 仓库：https://github.com/ttatatoa12138/ai-interview-coach
> 本地：`D:\second_project\ai-interview-coach`

---

## 一、这个项目现在能做什么

| 能力 | 状态 | 实现方式 |
|---|---|---|
| 健康检查接口 | ✅ | `GET /health` |
| 面试记录 CRUD | ✅ | `POST/GET /api/interviews`，数据存 PostgreSQL |
| AI 生成面试题 | ✅ | `POST /api/ai/questions`，调 DeepSeek 真实模型 |
| 无 Key 时自动降级 | ✅ | Mock 数据，测试/CI 不花钱 |
| 一键启动全栈 | ✅ | `docker compose up -d`（API + PG） |
| 数据持久化 | ✅ | named volume `pgdata`，容器重建数据不丢 |
| 自动化测试 | 🔄 进行中 | 已有 2 个测试通过，还差数据库测试 |

---

## 二、技术栈

| 层 | 技术 | 版本 | 为什么选它 |
|---|---|---|---|
| 语言 | Python | 3.13 | AI 生态最全 |
| Web 框架 | FastAPI | 0.163.2 | 自带 OpenAPI 文档、Pydantic 校验、异步 |
| ASGI 服务器 | Uvicorn | 0.54.0 | FastAPI 官方推荐，支持热重载 |
| ORM | SQLModel | 0.0.50 | FastAPI 作者出品，Pydantic + SQLAlchemy 合体 |
| 数据库 | PostgreSQL | 16-alpine | 大厂默认，支持 JSONB、事务可靠 |
| DB 驱动 | psycopg | 3.3.9 | psycopg 3，比 psycopg2 新 |
| 配置 | pydantic-settings | 2.16.4 | 环境变量集中管理 + 类型校验 |
| LLM SDK | openai | 3.65.0 | OpenAI 兼容协议，换厂商只改 base_url |
| LLM 服务 | DeepSeek | deepseek-flash | 便宜、中文强 |
| 容器 | Docker Desktop | 29.10.1 | WSL2 后端 |
| 编排 | Docker Compose | — | 多服务一键启动 |
| 测试 | pytest | 9.2.0 | Python 测试事实标准 |
| 覆盖率 | pytest-cov | 7.1.0 | 覆盖率报告 |
| 测试客户端 | httpx + TestClient | 0.29.0 | 进程内调用 FastAPI |

---

## 三、目录结构与职责

```
ai-interview-coach/
├── app/                        ← 后端代码（Python 包）
│   ├── main.py                 【组装层】创建 app、挂载路由、启动时建表
│   ├── db.py                   【数据连接】engine、会话依赖、建表
│   ├── schemas.py              【契约层】Pydantic 数据模型（请求/响应）
│   ├── core/
│   │   └── config.py           【配置层】环境变量集中管理
│   ├── models/
│   │   └── interview.py        【数据层】数据库表结构（SQLModel）
│   ├── routers/                【HTTP 层】网址 → 函数
│   │   ├── ai.py               AI 出题接口
│   │   └── interviews.py       面试记录 CRUD
│   └── services/               【业务层】真正的逻辑
│       └── ai.py               拼提示词、调 LLM、解析结果
│
├── tests/                      ← 测试
│   ├── test_smoke.py           机制验证（1+1=2）
│   └── test_api.py             /health 接口测试
│
├── docs/                       ← 文档
│   ├── docker-notes.md         Docker 学习笔记
│   ├── homework.md             每日作业
│   └── project-overview.md     本文件
│
├── Dockerfile                  镜像配方
├── compose.yml                 多服务编排
├── requirements.txt            Python 依赖清单
├── pytest.ini                  pytest 配置
├── .env                        真实密钥（不进 Git）
├── .env.example                配置模板（进 Git）
├── .gitignore                  Git 忽略规则
└── .dockerignore               构建忽略规则
```

---

## 四、文件依赖关系（静态，箭头 = import）

**规则：只能单向朝下，越往下越"纯粹"。**

```
                    main.py
                       │
        ┌──────────────┼───────────────┐
        ▼              ▼               ▼
  routers/ai.py   routers/interviews.py   db.py
        │              │    │             │
        │              │    └──────┐      │
        ▼              ▼           ▼      ▼
   services/ai.py  models/interview.py   (SQLModel)
        │              │
        │              │
        ▼              ▼
   core/config.py   schemas.py  ←──────────┘（routers 也用它）
        ▲
        │
   （被 services、db 共用）
```

### 精确的 import 清单

| 文件 | 它 import 了谁 |
|---|---|
| `main.py` | fastapi、`app.db`、`app.models.interview`、`app.routers.ai`、`app.routers.interviews` |
| `routers/ai.py` | fastapi、`app.schemas`、`app.services.ai` |
| `routers/interviews.py` | fastapi、sqlmodel、`app.db`、`app.models.interview`、`app.schemas` |
| `services/ai.py` | json、logging、openai、`app.core.config` |
| `models/interview.py` | datetime、sqlmodel |
| `db.py` | os、sqlmodel |
| `schemas.py` | datetime、pydantic |
| `core/config.py` | pydantic_settings（**谁都不依赖项目内模块，最底层**） |

### 三条铁律

1. **`schemas.py` / `core/config.py` 不 import 任何项目内模块** → 所以谁都能用它们
2. **`services/` 不 import `routers/`** → 业务逻辑不认识 HTTP
3. **`routers/` 不直接写业务** → 只做"收参数 → 调 service → 包返回"

> 反向 import（比如 `schemas.py` 去 import `routers`）会触发**循环导入**，Python 直接报 `ImportError`。

---

## 五、架构图（运行时）

```
                        ┌──────────────────────────────┐
                        │        浏览器 / 客户端         │
                        └───────────────┬──────────────┘
                                        │ HTTP :8000
                                        │
┌───────────────────────────────────────▼───────────────────────────────┐
│ Docker 网络：ai-interview-coach_default（172.18.0.0/16）                │
│                                                                       │
│  ┌─────────────────────────────────────────┐                          │
│  │ 容器 coach-api（python:3.13-slim）       │                          │
│  │ 进程：uvicorn --reload                   │                          │
│  │                                          │                          │
│  │  main.py ── routers ── services ── config│                          │
│  │                        │                 │                          │
│  │                        └─► OpenAI SDK     │                          │
│  └───────┬─────────────────────────┬────────┘                          │
│          │ SQLModel/SQLAlchemy      │ HTTPS                             │
│          │ psycopg                  │                                     │
│          ▼                          │                                     │
│  ┌───────────────────────┐          │                                     │
│  │ 容器 coach-db          │          │                                     │
│  │ postgres:16-alpine     │          │                                     │
│  │ healthcheck: pg_isready│          │                                     │
│  │ ┌────────────────────┐ │          │                                     │
│  │ │ 卷 pgdata          │ │          │                                     │
│  │ │ /var/lib/postgresql│ │          │                                     │
│  │ └────────────────────┘ │          │                                     │
│  └───────────────────────┘          │                                     │
└─────────────────────────────────────┼─────────────────────────────────────┘
                                      │
                                      ▼
                        ┌──────────────────────────────┐
                        │  DeepSeek API                 │
                        │  api.deepseek.com/v1          │
                        │  model: deepseek-flash        │
                        └──────────────────────────────┘
```

### 关键设计点

| 设计 | 说明 |
|---|---|
| **容器间用服务名通信** | API 连数据库用 `db:5432`，不是 `localhost` |
| **数据在卷里** | 删容器 ≠ 丢数据，只有 `docker compose down -v` 才删 |
| **健康检查** | `db` 显示 `(healthy)` 后 API 才启动（`depends_on: service_healthy`） |
| **密钥不进镜像** | `.env` 通过 `env_file` 注入，且被 `.gitignore` / `.dockerignore` 挡住 |
| **代码热重载** | `./app` 和 `./tests` 挂载进容器，改代码即生效 |

---

## 六、两条完整请求链路

### 链路 A：AI 出题（`POST /api/ai/questions`）

```
1. 客户端 POST {job_title, jd, count}
        ↓
2. FastAPI 用 QuestionRequest 校验 → 不合法直接 422（业务函数不执行）
        ↓
3. routers/ai.py：把参数交给 services/ai.py
        ↓
4. services/ai.py：
      settings.llm_enabled ? ──否──► 返回 Mock 数据
            │是
            ▼
      拼提示词（要求 JSON 输出）
            ▼
      OpenAI SDK → DeepSeek API（超时 30s）
            ▼
      解析 JSON → list[str]（失败则逐行兜底）
        ↓
5. routers 包成 QuestionResponse 返回 200
```

### 链路 B：创建面试记录（`POST /api/interviews`）

```
1. 客户端 POST {job_title, jd, resume_summary}
        ↓
2. InterviewCreate 校验（min_length 等）→ 不合法 422
        ↓
3. Depends(get_session) 注入数据库会话
        ↓
4. Interview(**payload) → session.add → commit → refresh
        ↓
5. 返回 201 + 含 id、created_at 的完整记录
```

---

## 七、我学到了什么（按主题，每条都有亲手验证）

### Git（第 1 天）

- [x] `init / add / commit / status / log / diff`
- [x] 三区模型：工作区 → 暂存区 → 仓库
- [x] 分支 = 41 字节指针；`switch / merge / branch -d`
- [x] 撤销：`restore / restore --staged / restore --source`
- [x] 远程：`remote add / push -u / clone / fetch / pull`、upstream 跟踪
- [x] 提交规范：`feat / fix / docs / refactor / build / chore`

### Docker（第 2 天）

- [x] 镜像 / 容器 / 仓库 / 层 四个概念
- [x] 容器 ≠ 虚拟机（共享内核、隔离进程）
- [x] `Dockerfile` 七条指令；`CMD` 用 JSON 数组（exec form）
- [x] 层缓存：改代码重建 **1.7 秒**（依赖层命中缓存）
- [x] `.dockerignore` 防止 `.git`、`.env` 进镜像
- [x] 端口映射 `-p 8000:8000`、NAT（容器看到的客户端 IP 是 `172.18.0.1`）
- [x] 国内镜像加速器排查：`/v2/` 401 不代表能用，**必须测 manifest 是否 200**
- [x] compose：services / volumes / healthcheck / depends_on / env_file
- [x] 挂载范围：改了宿主机文件容器看不到 → 就是没挂载
- [x] pip 走清华源 + `ARG PIP_INDEX_URL` 让镜像可移植

### FastAPI（第 3–4 天）

- [x] 装饰器路由、路径参数、自动 OpenAPI 文档 `/docs`
- [x] Pydantic 模型做请求/响应契约，自动 422 校验
- [x] `response_model` 过滤返回字段
- [x] `APIRouter(prefix, tags)` 分组
- [x] **依赖注入 `Depends(get_session)`** 管理数据库会话
- [x] `lifespan` 做启动初始化（建表）
- [x] `HTTPException` → 404/400

### 数据库（第 5 天）

- [x] SQLModel `table=True` 定义表；`Field(primary_key=True / index / max_length)`
- [x] 表自动映射成 `VARCHAR(100)`、`SERIAL`、`TIMESTAMPTZ`、索引
- [x] ORM 三连：`add → commit → refresh`
- [x] **必须在 `main.py` import 模型，否则表不会被注册创建**（经典坑）
- [x] 数据落库 vs 内存列表的差别：**重启后数据还在**

### LLM 接入（第 6 天）

- [x] OpenAI 兼容协议：`base_url` + `model` 换厂商只改配置
- [x] 提示词强制 JSON 输出 + 解析兜底
- [x] 超时（30s）、异常翻译（第三方异常 → `BusinessError`）
- [x] **Mock 降级**：配置不全就走假数据，测试/CI 不花钱
- [x] 密钥管理：`.env` / `.env.example` 分离，`git check-ignore` 验证

### 测试（第 7 天，进行中）

- [x] pytest 三条规则：`test_*.py` / `test_*()` / `assert`
- [x] `TestClient` 进程内调用（不走 TCP）
- [x] 断言状态码 **和** 响应体
- [x] `pytest.ini` 统一 `testpaths` / `addopts` / `filterwarnings`
- [ ] 数据库测试隔离（下一步）
- [ ] 覆盖率报告

---

## 八、常用命令速查

### Git

```powershell
git status                    # 先看再生任何事
git add .                     # 当前目录变更进篮子
git commit -m "feat: xxx"     # 存档
git push                      # 推上去
git log --oneline             # 时间线
git checkout -- 文件           # 丢弃未提交改动（危险）
```

### Docker

```powershell
docker compose up -d              # 起全部服务
docker compose up -d --build      # 依赖/镜像变了必须加 --build
docker compose up -d --force-recreate api   # 只重建某个容器（改了挂载/env）
docker compose ps                 # 服务状态
docker compose logs -f api        # 跟踪日志
docker compose restart api        # 重启
docker compose down               # 停并删容器（保留卷）
docker compose down -v            # ⚠️ 连卷一起删，数据没了
docker exec -it coach-db psql -U coach -d interview_coach   # 进数据库
docker exec coach-api python -m pytest                       # 跑测试
```

### 接口自测（容器内，避免编码问题）

```powershell
docker exec coach-api python -c "
import json, urllib.request
p = json.dumps({'job_title':'测试开发工程师','jd':'负责自动化测试体系建设，熟悉 pytest。','count':2}).encode()
req = urllib.request.Request('http://127.0.0.1:8000/api/ai/questions', data=p, headers={'Content-Type':'application/json'})
print(json.load(urllib.request.urlopen(req)))
"
```

---

## 九、提交时间线（9 次提交）

```
8a03d53  feat: 接入 DeepSeek LLM，支持真实模型与 Mock 降级
b91c0da  feat: 接入 PostgreSQL，用 SQLModel 实现数据持久化
98ffffa  build: 添加 compose 编排，API 与 PostgreSQL 一键启动
59b1c9a  feat: 新增 AI 出题接口，引入 services 业务层
34ae3f0  docs: 添加 Docker 学习笔记
bb21eb3  build: 添加 Dockerfile，实现 FastAPI 应用容器化
6d4c483  feat: 增加面试记录 CRUD 接口与 Pydantic 校验模型
e719252  feat: 添加 FastAPI 骨架与健康检查接口
4f90717  chore: 初始化项目结构与文件
```

---

## 十、已知问题 / 下一步

### 待改进（我会在代码评审里提）

| 问题 | 说明 |
|---|---|
| `db.py` 用 `os.getenv` 读配置 | 应该统一走 `core/config.py` 的 `settings`，配置入口要唯一 |
| 没有 Alembic 迁移 | 现在用 `create_all()`，改表结构会丢数据；生产必须用迁移 |
| 没有日志配置 | 只有默认 logging，缺结构化日志与请求 ID |
| 测试只有 2 个 | 缺数据库隔离、422/404 边界、service 单元测试 |

### 路线图

```
下一步（S2 数据层 + AI 收尾）
  ⬜ 测试数据库隔离（SQLite 内存 或 独立 PG 库）
  ⬜ pytest 覆盖率 ≥ 70%
  ⬜ AI 评分接口（score_answer）
  ⬜ Redis：缓存热门 JD 的题目 + 接口限流

之后（S3 前端）
  ⬜ React + TS + Vite 三页
  ⬜ 完整闭环：贴 JD → 出题 → 答题 → 评分 → 历史

最后（S4 CI/CD）
  ⬜ GitHub Actions：lint + pytest + docker build
  ⬜ 推镜像到 GHCR
  ⬜ README 架构图和演示 GIF
```

---

## 十一、面试时能讲的三段话（现在就能讲）

**① 工程化**
> "我把 FastAPI 应用容器化了，用 `python:3.13-slim` 打底，先 COPY requirements 再装依赖，这样改代码时依赖层命中缓存，重建只要 1.7 秒。用 compose 编排 API + PostgreSQL，`depends_on` 配合健康检查确保数据库真正就绪才启动 API，数据放 named volume，容器重建不丢数据。"

**② 分层与配置**
> "项目按 `routers → services → schemas` 分层，业务层完全不认识 HTTP，所以可以用 pytest 直接单元测试、不需要启动服务器。LLM 配置全部走环境变量，代码里不绑定任何厂商；没配 key 时自动降级 Mock，测试和 CI 都不会真的调 API。"

**③ 踩坑能力**
> "国内拉不了 Docker Hub，我配了 registry mirror，并发现 `/v2/` 返回 401 不代表可用，得实际请求 manifest 才能验证。pip 装依赖卡死，我在 Dockerfile 里用 `ARG PIP_INDEX_URL` 切清华源，同时保留构建参数以便在海外环境切回官方源。"

---

*生成于 2026-12-07 · 全部内容都来自实际做过、验证过的操作*
