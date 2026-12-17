# 模块手册 04 · 测试体系（pytest + Playwright）

> 对应目录：`tests/`、`frontend/e2e/`
> 一句话：**单元测试测函数对不对，集成测试测接口通不通，E2E 测用户点下来顺不顺；外部依赖（LLM/Redis）在测试里全部换成假的。**

---

## 1. 测试分层（金字塔）

```
        E2E（Playwright，5 条）           ← 浏览器点真实页面，最慢但最接近用户
      ┌─────────────────────┐
    集成测试（pytest + HTTP + 真实测试库）  ← 路由 + 数据库 + 缓存逻辑
   ┌───────────────────────┐
 单元测试（pytest 纯函数 / 服务 / 缓存）    ← 最快、最多
```

**当前数字**：`pytest` **61 passed**，覆盖率 **95.6%**（CI 门禁 90%）；Playwright **5 passed**。

| 测试文件 | 层级 | 测什么 |
|---|---|---|
| `test_smoke.py` | 机制 | 环境、健康检查可用 |
| `test_api.py` | 集成 | `/`、`/health` |
| `test_interviews.py` | 集成 | interviews 增/查/删、404、422 |
| `test_ai_api.py` | 集成 | 出题接口（Mock）、参数校验 |
| `test_ai_service.py` | 单元 | 出题服务：缓存命中、Mock、异常 |
| `test_ai_parse.py` | 单元 | 模型输出解析（JSON/围栏/兜底） |
| `test_cache.py` | 单元 | cache_get/cache_set/make_cache_key、Redis 失败降级 |
| `test_score_api.py` | 集成 | 评分接口（Mock）、422 校验 |
| `test_scoring_service.py` | 单元 | 评分：Mock、JSON 解析、分数钳制、假 OpenAI 覆盖真实路径、条目数不一致、网络异常 |
| `test_practices_api.py` | 集成 | practices 增/查/删/404 |
| `test_rate_limit.py` | 集成 | 窗口内放行、超限 429+Retry-After、分 scope 独立、Redis 挂放行 |
| `frontend/e2e/practice-flow.spec.ts` | E2E | 完整主流程 + 空状态 + 过期草稿清理 |
| `frontend/e2e/history.spec.ts` | E2E | 历史页展开详情/删除 + 列表序号与数据库编号 |

---

## 2. pytest 运行命令

```bash
# 容器内跑全部（环境与 CI 一致）
docker exec coach-api python -m pytest -q

# 覆盖率报告（哪行没执行）
docker exec coach-api python -m pytest --cov=app --cov-report=term-missing

# 只跑某个文件 / 某个用例 / 按名字筛
docker exec coach-api python -m pytest tests/test_rate_limit.py -v
docker exec coach-api python -m pytest tests/test_score_api.py -k empty_answer -v

# 失败时显示更详细（默认就有 traceback）；-x 遇到第一个失败就停
docker exec coach-api python -m pytest -x

# CI 里用的命令（pytest.ini 外再指定门禁）
python -m pytest --cov=app --cov-report=term-missing --cov-fail-under=90
```

> ⚠️ 容器里的 `coach-api` 挂载了 `./tests` 与 `./app`，改完不用重建就会生效。

---

## 3. `tests/conftest.py` 逐段解释

```python
# ① 测试库地址：默认指向容器里的 interview_coach_test；CI 用环境变量覆盖
TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "postgresql+psycopg://coach:coach_dev_pwd@db:5432/interview_coach_test")
test_engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)

# ② 整个测试会话：开始建表，结束删表
@pytest.fixture(scope="session", autouse=True)
def create_tables():
    SQLModel.metadata.create_all(test_engine)
    yield
    SQLModel.metadata.drop_all(test_engine)

# ③ 每个测试前清空两张表，并让自增 id 从 1 开始
@pytest.fixture(autouse=True)
def clean_tables():
    with Session(test_engine) as session:
        session.exec(text("TRUNCATE TABLE interviews, practices RESTART IDENTITY CASCADE"))
        session.commit()
    yield

# ④ 测试用数据库会话
def get_test_session():
    with Session(test_engine) as session:
        yield session

# ⑤ client：用 dependency_overrides 把生产会话换成测试会话
@pytest.fixture()
def client():
    app.dependency_overrides[get_session] = get_test_session
    yield TestClient(app)
    app.dependency_overrides.clear()

# ⑥ 所有测试默认禁用真实 LLM（强制 Mock）
@pytest.fixture(autouse=True)
def disable_real_llm(monkeypatch):
    monkeypatch.setattr(settings, "llm_api_key", "")

# ⑦ 所有测试默认关闭限流
@pytest.fixture(autouse=True)
def disable_rate_limit(monkeypatch):
    monkeypatch.setattr(settings, "rate_limit_enabled", False)
```

**为什么 `TestClient(app)` 不加 `with`**：`with` 会触发 lifespan（建表/连库）——测试里我们自己管理测试库，不想碰开发库。

**为什么 `autouse=True`**：每个测试都自动拥有这些行为，不用每个文件重复写。

---

## 4. 写测试的套路（例子）

### 例子 A：测一个接口

```python
def test_create_practice_returns_201_and_persists(client):
    payload = {
        "job_title": "AI 全栈开发",
        "jd": "负责大模型应用的后端开发与前端联调，熟悉 FastAPI 与 Docker。",
        "result": {"total_score": 85, "summary": "不错",
                   "items": [{"question": "Q1", "answer": "A1", "score": 85, "comment": "好"}]},
    }
    response = client.post("/api/practices", json=payload)
    assert response.status_code == 201
    body = response.json()
    assert body["id"] == 1                    # clean_tables 让 id 从 1 开始
    assert body["total_score"] == 85
    assert client.get("/api/practices/1").json()["summary"] == "不错"
```

**三段式**：准备数据（arrange）→ 调接口（act）→ 断言（assert）。

### 例子 B：测业务函数（不经过 HTTP）

```python
from app.services import scoring
from app.schemas import AnswerItem

def test_mock_score_is_deterministic():
    result = scoring.score_answers("AI 全栈开发", "负责后端开发",
                                   [AnswerItem(question="Q", answer="短")])
    assert result.items[0].score == 40       # 40 + len("短")//5
```

### 例子 C：用假对象替换外部依赖（monkeypatch）

**替换 OpenAI 客户端**（`tests/test_scoring_service.py`）：

```python
def _fake_openai(content: str):
    def factory(**kwargs):
        def create(**kw):
            return SimpleNamespace(choices=[SimpleNamespace(
                message=SimpleNamespace(content=content))])
        return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    return factory

def test_llm_path_parses_scores(monkeypatch):
    monkeypatch.setattr(settings, "llm_api_key", "fake-key")      # 让 llm_enabled=True
    monkeypatch.setattr(settings, "llm_base_url", "http://fake")
    monkeypatch.setattr(settings, "llm_model", "fake-model")
    monkeypatch.setattr(scoring, "OpenAI", _fake_openai(json.dumps({...})))
    result = scoring.score_answers("岗", "JD", ITEMS)
    assert result.total_score == 100    # 模型给 120 会被钳到 100
```

**替换 Redis 客户端**（`tests/test_rate_limit.py`）：

```python
class _FakeRedis:
    def __init__(self): self.counts = {}; self.expires = []
    def incr(self, key): self.counts[key] = self.counts.get(key, 0) + 1; return self.counts[key]
    def expire(self, key, seconds): self.expires.append((key, seconds))

@pytest.fixture()
def fake_redis(monkeypatch):
    fake = _FakeRedis()
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    monkeypatch.setattr(settings, "rate_limit_per_minute", 2)
    monkeypatch.setattr(rate_limit, "get_redis", lambda: fake)
    return fake
```

**monkeypatch 的规则**：测试结束后自动还原，不需要手写清理。

> ⚠️ 注意 `monkeypatch.setattr(模块, "名字", 值)` 里的 `模块` 必须是**被查找的位置**：`services/scoring.py` 里是 `from openai import OpenAI`，所以 patch `scoring.OpenAI`；`core/rate_limit.py` 里是 `from app.cache import get_redis`，所以 patch `rate_limit.get_redis`。

---

## 5. 覆盖率报告怎么看

```
Name                        Stmts   Miss  Cover   Missing
app/cache.py                   30      2    93%   28, 33
app/services/scoring.py        68      2    97%   66-67
TOTAL                         383     17    96%
```

- `Stmts` 可执行语句数；`Miss` 没跑到的；`Cover` 百分比；`Missing` 行号
- **不追求 100%**：分支兜底、日志等偶发路径收益低；**90% 门禁 + 关键分支全测**更现实
- 优先补的是“重要但没测的路径”（比如之前评分服务的真实 LLM 分支只有 35% → 补了假 OpenAI 测试）

---

## 6. Playwright E2E

### 6.1 准备

```bash
cd frontend
npm install
# 首次下载浏览器（国内加镜像，约 126MB）
# PowerShell: $env:PLAYWRIGHT_DOWNLOAD_HOST="https://cdn.npmmirror.com/binaries/playwright"
# bash:       export PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright
npx playwright install chromium
```

**运行前提**：后端在 `http://127.0.0.1:8000`（`docker compose up -d db redis api`）；前端由 Playwright 的 `webServer` 自动起（`npm run dev`，:5173；本地已有 dev server 会复用）。

### 6.2 配置（`playwright.config.ts` 要点）

```ts
export default defineConfig({
  testDir: "./e2e",
  workers: 1,                          // 共享同一个后端/数据库，串行更稳
  retries: process.env.CI ? 1 : 0,     // CI 偶发抖动重试一次
  timeout: 90_000,
  use: { baseURL: "http://localhost:5173", trace: "on-first-retry", screenshot: "only-on-failure" },
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: "npm run dev", url: "http://localhost:5173", reuseExistingServer: !process.env.CI, timeout: 60_000,
  },
});
```

用 `E2E_BASE_URL` 可以指向已部署的环境（例如以后部署好的公网地址）。

### 6.3 五条用例在测什么

**① 主流程**（`practice-flow.spec.ts`）——每步都用**用户看到的文字**定位：

```ts
await page.getByLabel("岗位名称").fill(jobTitle);
await page.getByLabel("职位描述（JD）").fill(jd);
await page.getByLabel("题目数量").selectOption("2");
await page.getByRole("button", { name: "生成面试题" }).click();
await expect(page.getByRole("heading", { name: "为你生成的面试题" })).toBeVisible({ timeout: 60_000 });
...
await page.getByRole("button", { name: /开始答题/ }).click();
await expect(page).toHaveURL(/\/practice$/);
// 草稿存 sessionStorage 且带 expiresAt；localStorage 里不应再有
await page.reload();                                   // 刷新后从 sessionStorage / 路由 state 恢复题目
await expect(page.locator('textarea[id^="answer-"]')).toHaveCount(2);
await expect(page.getByRole("button", { name: "提交评分" })).toBeDisabled();   // 未答完禁用
// 逐题填入 → 提交 → 评分结果 → 保存（保存后草稿被清空）→ 查看历史 → 展开详情 → 删除（dialog 自动确认）
```

**② 空状态**：清掉 `sessionStorage.practice:draft`（和旧的 localStorage 残留）→ 打开 `/practice` → 看到“还没有题目”和“去出题”。

**③ 过期草稿与旧版残留**：往 sessionStorage 塞一份 `expiresAt` 已过去的草稿、往 localStorage 塞一份旧格式草稿 → 打开 `/practice` 应显示空状态、两种存储里的 `practice:draft` 都被清掉。

**④ 历史页（详情/删除）**：用 `request.post("/api/practices", {...})` 直接造一条记录（比走 UI 快且稳定）→ 打开 `/history` → 展开看评语 → 点删除（先 `page.once("dialog", d => d.accept())`）→ 记录消失。

**⑤ 历史页（列表序号 / 数据库编号）**：造两条记录 → 每张卡片的「第 N 条」必须等于它的位置 → 最新记录在第一张且显示「第 1 条」→ 展开后显示 `记录编号：#<数据库 id>` → 删除后剩余列表重新编号。

**定位器优先级**（Playwright 官方推荐）：`getByRole` > `getByLabel` > `getByPlaceholder` > `getByText` > CSS。
好处：用户看到什么就测什么；改样式 class 不会把测试搞坏。

**为什么不用固定的“AI 全栈开发”当作断言**：每次运行用 `E2E 主流程岗-${Date.now()}` 这种唯一名字，避免和其他记录混在一起，也方便测试后删除。

### 6.4 运行与调试

```bash
npm run e2e                       # 无头跑（列表输出）
npm run e2e:headed                # 有界面看浏览器操作（本机有显示器时）
npx playwright test e2e/history.spec.ts -g "历史页"   # 只跑某条
npx playwright test --debug       # 一步步调试
# 失败时看：test-results/<用例名>/ 下有截图、错误上下文、trace（trace 可用 npx playwright show-trace 打开）
```

### 6.5 E2E 常见坑

| 坑 | 说明 | 对策 |
|---|---|---|
| 异步没等完就断言 | 出题/评分要 3 秒以上 | 用 `await expect(...).toBeVisible({ timeout: 60_000 })`（自动等待重试） |
| 多元素匹配报错 | “查看详情”在每张卡片都有 | 先定位到卡片 `page.locator("ul > li").filter({ hasText: jobTitle })` 再 `.getByRole(...)` |
| `confirm()` 弹窗没人点 | 删除会卡住 | `page.once("dialog", d => d.accept())` |
| Worker 并发互相干扰 | 共享后端数据库 | `workers: 1`、`fullyParallel: false` |
| 端口/浏览器启动失败 | 系统/沙箱限制 Edge | 用 Playwright 自带 chromium，不用系统浏览器 |
| CI 中 503/连接拒绝 | 代理 target 用了 localhost 可能解析到 IPv6 | 代理 target 用 `127.0.0.1:8000`（本项目已改） |
| 测试留下脏数据 | 失败时没删 | 每个用例结束后可以 API 清理；本项目在用例内删除自己造的记录 |

---

## 7. 注意事项

- 测试文件里的断言要**确定**：不断言 AI 生成的具体内容（不可控），只断言结构/数量/状态
- 需要断言“真实模型路径”时，用假 OpenAI 返回固定 JSON（本项目做法）
- 测试之间**不能共享状态**：每个用例自造数据、自己清理
- 不要在生产库跑测试（`conftest.py` 已强制测试库）
- E2E 里如果后端带真实 LLM key，流程仍然能跑，只是慢一点；CI 不配 key → Mock，秒级
- 新加接口/页面时：至少补 1 个 pytest + 关键路径补 1 条 E2E
