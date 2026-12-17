# 模块手册 06 · CI/CD（GitHub Actions）

> 对应文件：`.github/workflows/ci.yml`
> 一句话：**每次 push / PR / 手动触发，GitHub 都帮你在云上跑：后端测试（+覆盖率门禁）→ 前端类型检查和构建 → 浏览器 E2E → 构建并推送前后端镜像到 GHCR。**

---

## 1. 工作流总览

```
on: push(main) / pull_request / workflow_dispatch
                 │
                 ▼
┌──────────────┐   ┌──────────────┐
│  test        │   │  frontend    │      ← 并行
│ 临时 PG(15432)│   │ node 22      │
│ pytest+覆盖率 │   │ npm ci       │
│ 门禁 90%     │   │ typecheck    │
└──────┬───────┘   │ build        │
       │           └──────┬───────┘
       └────────┬──────────┘
                ▼
        ┌──────────────┐
        │  e2e         │  needs: [test, frontend]
        │ 临时 PG(15432)│
        │ 启动后端(Mock)│   ← 不配 LLM key，确定性、不花钱
        │ npm ci       │
        │ playwright   │
        │ chromium     │
        └──────┬───────┘
               ▼
        ┌──────────────┐
        │  build       │  needs: [test, frontend, e2e]
        │ 构建并推送     │
        │ 后端+前端镜像  │  → GHCR
        └──────────────┘
```

**任何一个前置 job 失败，后面的都不会跑** → 保证推上去的镜像一定是测试全绿的。

---

## 2. 逐个 job 解释

### ① `test`（后端测试，约 1 分钟）

```yaml
services:
  postgres:
    image: postgres:16-alpine
    env: {POSTGRES_USER: coach, POSTGRES_PASSWORD: coach_dev_pwd, POSTGRES_DB: interview_coach_test}
    ports: ["15432:5432"]          # 宿主机 15432（避开本地 5432 和 Windows 保留段 55432）
    options: --health-cmd "pg_isready -U coach -d interview_coach_test" ...
steps:
  - checkout → setup-python 3.13 (cache: pip) → pip install -r requirements.txt
  - env: TEST_DATABASE_URL=...@localhost:15432/interview_coach_test
    run: python -m pytest --cov=app --cov-report=term-missing --cov-fail-under=90
```

- `services:` 是 GitHub 为这个 job 起的临时容器（job 结束就销毁）
- 测试通过 `TEST_DATABASE_URL` 环境变量找到它（见 `tests/conftest.py`）
- `cache: pip` 缓存依赖：依赖不变时安装从 20 秒变 2 秒

### ② `frontend`（前端类型检查 + 构建，约 1 分钟）

```yaml
steps:
  - checkout
  - setup-node 22 + cache npm（cache-dependency-path: frontend/package-lock.json）
  - working-directory: frontend → npm ci → npm run typecheck → npm run build
```

- `npm ci`（按 lockfile 精确安装，比 `npm install` 快且可复现）
- `typecheck` 就是 `tsc --noEmit`；`build` 是 `tsc --noEmit && vite build`

### ③ `e2e`（端到端，约 2~4 分钟）

```yaml
needs: [test, frontend]
services: postgres（同 ①）
steps:
  - checkout → setup-python → pip install -r requirements.txt
  - 启动后端（不配 LLM key → Mock）：
      DATABASE_URL=...@localhost:15432/interview_coach_test
      nohup python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 &
      循环 curl /health 等它就绪（最多 30 秒，失败打印日志）
  - setup-node 22 → working-directory: frontend → npm ci
  - npx playwright install --with-deps chromium
  - npx playwright test          # webServer 自动起前端 dev :5173
  - if: failure() → upload-artifact 上传 playwright-report 和 test-results
```

**关键细节：**

| 细节 | 原因 |
|---|---|
| 不配 `LLM_API_KEY` | Mock 秒回、不花钱、断言确定 |
| 后端 `--host 127.0.0.1` + Vite 代理 target 也是 `127.0.0.1:8000` | 避免 `localhost` 在 Ubuntu 解析成 IPv6 造成连接拒绝 |
| 临时 PG 服务容器用 15432 | 与本地、与其他 job 分开 |
| `CI=true`（GitHub 自动设置） | playwright.config 里据此：不上传? 用 list+html 报告、retries=1、不复用服务器 |
| E2E 失败上传报告 | 在 Actions 页面下载 artifact 用 `npx playwright show-trace` 看回放 |

### ④ `build`（构建并推送镜像）

```yaml
needs: [test, frontend, e2e]
permissions: { contents: read, packages: write }     # 推 GHCR 必须 packages: write
steps:
  - checkout
  - if: github.event_name == 'push' → docker/login-action 登录 ghcr.io
        username: ${{ github.actor }}    password: ${{ secrets.GITHUB_TOKEN }}
  - docker/build-push-action（后端，context: .）
        tags: ghcr.io/<owner>/<repo>:${{ github.sha }} 和 :latest
        cache-from/cache-to: type=gha
  - docker/build-push-action（前端，context: ./frontend）
        tags: ghcr.io/<owner>/<repo>-web:${{ github.sha }} 和 :latest
```

- `GITHUB_TOKEN` 是自动注入的密钥，不需要自己配
- **`${{ github.sha }}` tag**：每个 commit 一个不可变镜像，可追溯到具体代码版本
- PR 只构建不推送（`push: ${{ github.event_name == 'push' }}`）
- `type=gha` 缓存：Docker 层缓存存到 Actions 缓存里，下次重建快很多
- ⚠️ 仓库名必须全小写（GHCR 要求）；`${{ github.repository }}` 是 `owner/repo`

---

## 3. 权限（最小权限原则）

```yaml
permissions:
  contents: read          # 全局：只读代码，默认不允许任何写操作
```
只有 `build` job 在自己作用域里加了 `packages: write`。

---

## 4. 在本地复现 CI（act）

你的电脑上装了 `act`（`D:\second_project\tools\act\act.exe`），可以本地跑 workflow：

```powershell
$env:DOCKER_HOST = "npipe:////./pipe/dockerDesktopLinuxEngine"
$env:Path += ";C:\Program Files\Docker\Docker\resources\bin"
D:\second_project\tools\act\act.exe push -j test --action-offline-mode --pull=false
```

只跑某个 job：`-j test`。看 job 列表/解析：`act -l`（不执行）。

**踩过的坑（已解决）：**

| 问题 | 原因 | 解法 |
|---|---|---|
| act 报 `.cache\act` 无权限 | 沙箱/权限 | 用可写缓存目录 `--action-cache-path`，或普通终端（系统会话）运行 |
| act 找不到 `docker-credential-desktop` | PATH 里没有 Docker bin | `$env:Path += ";C:\Program Files\Docker\Docker\resources\bin"` |
| 服务容器端口冲突 | 5432 被本地 db 占用 | CI 里服务映射到 15432 |
| 55432 绑定失败 | 落在 Windows Hyper-V 保留端口段 | `netsh int ipv4 show excludedportrange protocol=tcp` 查看后改用 15432 |
| act 不能跑 `e2e`（较重） | 需要 npm ci + 浏览器下载 | 本地用 `npm run e2e` 直接验证即可 |
| 镜像加速器 | 只能验证 manifest（`curl` 看 200） | 别只看 `/v2/` 返回 401 |

> 本地验证过：`act -l` 正确解析 4 个 job 及依赖；`act` 真实跑过 `test` job（当时 28 个测试全绿，`Job succeeded`）；后端 pytest（现 61 个）、前端 typecheck/build、Playwright E2E（现 5 条）均在本机分别跑通。E2E job 的每一步（起后端→npm ci→Chromium→Playwright）也在本机复现过；首次在 GitHub 上真跑时若遇网络/浏览器下载问题，看 Actions 日志或上传的 playwright-report。

---

## 5. 你会看到的 GitHub 页面

- **Actions 标签**：每次 push 有一条运行记录，job 有绿勾/红叉
- **Packages**：推送成功后能看到两个镜像（后端 `ai-interview-coach`、前端 `ai-interview-coach-web`），每个 tag 带 commit sha
- **Age/Branch**：PR 触发时也能单独跑

---

## 6. 注意事项

- 因为仓库/账号状态，第一次要在 Actions 页面点过「Enable Actions」或 `workflow_dispatch` 手动触发一次
- 不要在 workflow 里打印 `${{ secrets.XXX }}`；本流程只用了自动的 `GITHUB_TOKEN`
- `pull_request` 触发的 job 里拿不到 secrets（安全设计），所以推镜像只在 push 时做
- 若以后加数据库迁移：在 CI test job 跑 `alembic upgrade head`，部署脚本在启动 api 前也跑一次
- 若前端改成 `npm ci` 之前要跑其他生成步骤，记得 lockfile 要同步提交（`package-lock.json` 已入库）
- 建议分支保护：`main` 要求 PR + 检查全绿才能合并（GitHub 设置里配）

---

## 7. 命令速查

```bash
# 本地
act -l                                    # 解析并列出 jobs
act push -j test --action-offline-mode --pull=false
act push -j frontend --action-offline-mode --pull=false

# 验证 workflow 语法（任选其一）
act -l
python -c "import yaml;print(yaml.safe_load(open('.github/workflows/ci.yml',encoding='utf-8'))['jobs'].keys())"

# 手动触发（GitHub 网页 / gh CLI）
gh workflow run ci.yml
gh run list --workflow=ci.yml
gh run watch
```
