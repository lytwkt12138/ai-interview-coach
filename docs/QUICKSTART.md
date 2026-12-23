# 快速开始（新人版）

> 目标：**一个没接触过这个项目的人，照着这份文档能把项目跑起来并验证全部功能。**
> 分两条路：**Docker 一键启动**（推荐，不需要懂开发）和**本地开发模式**（要改代码时用）。

---

## 0. 先装两个东西

| 软件 | 版本要求 | 下载地址 | 用来干什么 |
|---|---|---|---|
| **Docker Desktop** | 最新版 | https://www.docker.com/products/docker-desktop/ | 跑数据库、Redis、后端、前端（一键启动） |
| **Git** | 任意 | https://git-scm.com/ | 下载代码 |
| Node.js 22+ | 只有"本地开发模式"和跑 E2E 需要 | https://nodejs.org/ | 跑前端开发服务器 / Playwright |

> **Windows 用户注意**：Docker Desktop 需要开启虚拟化（BIOS 里的 VT-x/SVM）和 WSL2。
> 装完 Docker Desktop 后，**任务栏右下角鲸鱼图标变绿**才说明引擎已启动。

---

## 一、方式 A：Docker 一键启动（推荐）

**适合：演示、面试展示、只想看效果、不打算改代码。**

### 步骤 1：下载代码

```bash
git clone https://github.com/ttaotao12138/ai-interview-coach.git
cd ai-interview-coach
```

### 步骤 2（可选）：配置 AI 密钥

**不做这一步也能跑**，只是"出题 / 评分"会返回**内置的确定性 Mock 数据**，不会真的调用大模型。

想用真实 AI：

```bash
# Windows
copy .env.example .env

# macOS / Linux
cp .env.example .env
```

然后用编辑器打开 `.env`，填入：

```
LLM_API_KEY=sk-你的密钥
LLM_BASE_URL=https://api.deepseek.com
LLM_MODEL=deepseek-flash
```

> ⚠️ `.env` 已在 `.gitignore` 里，**不会被提交**。密钥不要贴到聊天/截图里。

### 步骤 3：一键启动

```bash
docker compose up -d --build
```

**第一次会慢（3~8 分钟）**：要下载镜像、装 Python 依赖、装前端 npm 依赖、构建前端。之后再启动只要几秒。

**看到四个服务都是 running/healthy 就成了：**

```bash
docker compose ps
```

```
coach-db     Up (healthy)    5432
coach-redis  Up (healthy)    6379
coach-api    Up (healthy)    8000
coach-web    Up              8080
```

### 步骤 4：打开浏览器

```
http://localhost:8080
```

**三个页面（顶部导航切换）：**

| 地址 | 页面 | 说明 |
|---|---|---|
| http://localhost:8080/ | 出题 | 填 JD → 生成面试题 → 开始答题 |
| http://localhost:8080/practice | 答题 | 逐题作答 → 提交评分 → 查看结果 → 保存到历史 |
| http://localhost:8080/history | 历史 | 练习记录列表，可展开看逐题答案与评语，可删除 |

### 步骤 5：手动验证主流程

1. `/` 页面点「填入示例 JD」→ 点「生成面试题」→ 3~5 秒出题
2. 点「开始答题 →」→ 每题填答案（全部填完「提交评分」才可点）
3. 点「提交评分」→ 显示总分 + 每题分 + 评语
4. 点「保存到历史记录」→ 显示“已保存”
5. 去「历史」→ 看到记录 → 「查看详情」→ 看答案与评语 → 「删除」可删

### 常用操作

```bash
docker compose ps                 # 看状态
docker compose logs -f api        # 跟踪后端日志（Ctrl+C 退出）
docker compose down               # 停止并删除容器（数据保留在卷里）
docker compose down -v            # ⚠️ 连数据一起删（数据库清空）
```

---

## 二、方式 B：本地开发模式

**适合：要改代码的人。** 后端用 Docker，前端在本机跑（有热更新）。

### 步骤 1：启动后端三件套

```bash
docker compose up -d db redis api
```

### 步骤 2：启动前端

```bash
cd frontend
npm install          # 第一次需要
npm run dev
```

> **Windows 报 "npm.ps1 无法加载"** → 用 `npm.cmd run dev`，或执行一次：
> ```powershell
> Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
> ```

### 步骤 3：打开浏览器

```
http://localhost:5173
```

**注意端口不同**：开发模式前端在 **5173**，Docker 模式在 **8080**。

### 为什么开发模式不用配 CORS

Vite 把 `/api` 开头的请求**代理**给 `http://127.0.0.1:8000`（配置在 `frontend/vite.config.ts`）：

```
浏览器 → localhost:5173/api/xxx
            ↓ Vite 代理
         127.0.0.1:8000/api/xxx
```

浏览器只访问一个源（5173），所以**不存在跨域**。生产环境的 nginx 做的是同一件事。

---

## 三、跑测试

### 后端（pytest）

```bash
# 在容器里跑（环境与 CI 一致）
docker exec coach-api python -m pytest -q

# 带覆盖率
docker exec coach-api python -m pytest --cov=app --cov-report=term-missing
```

### 前端（类型检查 + 构建）

```bash
cd frontend
npm run typecheck
npm run build
```

### 端到端（Playwright）

**需要同时满足**：后端在 `http://127.0.0.1:8000`、前端 dev server 在 `http://localhost:5173`。
（`playwright.config.ts` 会自动启动前端 dev server；后端要先起好。）

```bash
cd frontend
npm install
# 首次需要下载浏览器（国内用镜像）
# PowerShell: $env:PLAYWRIGHT_DOWNLOAD_HOST="https://cdn.npmmirror.com/binaries/playwright"
# bash: export PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright
npx playwright install chromium
npm run e2e
```

**5 条 E2E 用例**：完整主流程（出题→答题→评分→保存→历史→删除）、答题页空状态、过期草稿清理、历史详情展开与删除、列表序号与数据库编号。

---

## 四、端口清单（避免冲突）

| 端口       | 谁在用         | 什么时候用                 |
| -------- | ----------- | --------------------- |
| **8080** | 前端容器（nginx） | Docker 模式访问入口         |
| 5173     | Vite 开发服务器  | 本地开发模式 / E2E          |
| 8000     | FastAPI     | 后端接口、`/docs` 接口文档     |
| 5432     | PostgreSQL  | 数据库（可用 DBeaver 连）     |
| 6379     | Redis       | 缓存、限流（可用 redis-cli 连） |
| 15432    | CI 里的临时数据库  | 只在跑流水线时占用             |

> 如果 8080 被别的程序占了，改 `compose.yml` 里 `frontend.ports` 的左边数字（例如 `"8081:80"`）。

---

## 五、排错表

| 现象 | 原因 | 解决 |
|---|---|---|
| `docker: command not found` | 没装 Docker / 没启动 | 打开 Docker Desktop，等鲸鱼变绿 |
| `Cannot connect to the Docker daemon` | 引擎没起来 | 同上；或重启 Docker Desktop |
| `port is already allocated` | 端口被占（常见 5432） | 停掉本地已有的 PostgreSQL，或改端口映射 |
| `coach-api` 显示 `unhealthy` | 后端启动时数据库还没就绪 | `docker compose up -d --force-recreate api` |
| 页面打开是空白 | 前端 JS 报错 | F12 看 Console；`docker compose logs frontend` |
| 出题提示"无法连接后端" | 后端没起来 | `docker compose ps` 看 coach-api 是否 healthy |
| 出题/评分返回的是固定假数据 | 没配 LLM 密钥，走了 Mock | 按步骤 2 配置 `.env` 后 `docker compose restart api` |
| 出题/评分提示“请求过于频繁”（429） | 触发了限流（默认每 IP 每分钟 60 次/接口） | 等 1 分钟，或在 `.env` 调 `RATE_LIMIT_PER_MINUTE` 后重启 api |
| 刷新 `/history` 报 404 | nginx 没配 SPA 回退 | 检查 `frontend/nginx.conf` 里的 `try_files` |
| `npm.ps1 无法加载` | PowerShell 执行策略 | `npm.cmd run dev` |
| `ENOENT: no such file package.json` | 在错误目录跑 npm | 先 `cd frontend` |
| Playwright 报浏览器未安装 | 没下载浏览器 | `npx playwright install chromium`（国内加镜像变量） |

---

## 六、数据在哪 / 怎么重置

| 数据 | 存放位置 | 删了会怎样 |
|---|---|---|
| PostgreSQL 数据 | Docker 卷 `ai-interview-coach_pgdata` | 练习记录清空 |
| Redis 缓存 / 限流计数 | Docker 卷 `ai-interview-coach_redisdata`（AOF） | 缓存丢失，下次重新生成；限流计数清零 |

```bash
# 看卷
docker volume ls

# 彻底重置（连数据一起删）
docker compose down -v
docker compose up -d --build
```

---

## 七、验收清单（交付给别人的标准）

- [ ] `docker compose up -d --build` 四个服务全部起来
- [ ] http://localhost:8080 能打开出题页
- [ ] 刷新 http://localhost:8080/history 不 404
- [ ] http://localhost:8080/api/practices 返回 JSON 数组
- [ ] 走通主流程：出题 → 答题 → 评分 → 保存 → 历史
- [ ] `docker compose down` 再 `up -d`，历史记录还在（说明卷生效）
- [ ] `docker exec coach-api python -m pytest -q` → 61 passed
- [ ] `cd frontend && npm run typecheck && npm run build` 通过
- [ ] `cd frontend && npm run e2e` → 3 passed（需后端已启动）
