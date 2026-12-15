# 模块手册 01 · 后端（FastAPI）

> 对应目录：`app/`、`tests/`
> 一句话：**HTTP 请求进来后，先过校验和限流，再交给业务层，业务层调 AI / 数据库 / 缓存，最后把结果按 `schemas.py` 的格式返回。**

---

## 1. 文件地图

| 文件 | 负责什么 | 类比 |
|---|---|---|
| `app/main.py` | 创建 app、挂路由、CORS、日志、lifespan 建表 | 总装车间 |
| `app/db.py` | 数据库引擎 + `get_session()` 依赖 | 管数据库连接 |
| `app/cache.py` | Redis 客户端 + `cache_get / cache_set / make_cache_key` | 管缓存读写 |
| `app/core/config.py` | 全部配置（读 `.env` / 环境变量） | 配置总表 |
| `app/core/exceptions.py` | `BusinessError` 异常类型 | 业务层的“错误语言” |
| `app/core/rate_limit.py` | Redis 限流依赖（429） | 门口发号机 |
| `app/schemas.py` | 请求/响应数据结构（Pydantic） | 接口契约 |
| `app/models/*.py` | 数据库表（SQLModel） | 表结构 |
| `app/routers/*.py` | HTTP 路由：收参数、调 service、返回 | 前台接待 |
| `app/services/*.py` | 业务逻辑：拼提示词、调 LLM、解析、缓存 | 真正干活的 |

**依赖方向**：`main → routers → services → (schemas / core / cache / db)`，只能向下 import。

---

## 2. 请求进来后发生什么（完整例子）

以 `POST /api/ai/questions` 为例，请求体：

```json
{
  "job_title": "AI 全栈开发",
  "jd": "负责大模型应用的后端开发与前端联调，熟悉 FastAPI 与 Docker。",
  "count": 3
}
```

```
1. uvicorn 收到 HTTP 请求
2. FastAPI 匹配路由 POST /api/ai/questions
3. 运行依赖：Depends(rate_limit_for("questions"))
   → Redis 执行 INCR rate:questions:<你的IP>
   → 第一次访问时 EXPIRE 60 秒
   → 超过 60 次/分钟 → 直接返回 429 + Retry-After: 60（业务函数不执行）
4. Pydantic 校验 QuestionRequest
   → job_title 长度 < 2 或 jd < 10 等 → 自动返回 422，并指出哪个字段错了
5. 进入 create_questions()（routers/ai.py）
   → 调 services/ai.py 的 generate_questions(...)
6. services/ai.py：
   → make_cache_key(job_title, jd, count)     # 内容指纹
   → cache_get(key)：命中就返回（约 0.01 秒）
   → 未命中 → 构造提示词 → OpenAI SDK 调 DeepSeek
   → _parse_questions() 解析 JSON
   → cache_set(key, questions, ttl=3600)      # 写回缓存
   → 返回 list[str]
7. routers/ai.py 包装成 QuestionResponse → FastAPI 序列化 JSON 返回 200

任何一步业务异常（如 LLM 不可用）→ services 抛 BusinessError
   → routers 捕获 → HTTPException(502, detail=...) → 前端显示红色错误条
```

**记住这个模板，任何接口都是这个顺序。**

---

## 3. 接口清单

| 方法 | 路径 | 说明 | 限流 |
|---|---|---|---|
| GET | `/health` | 健康检查，返回 `{"status":"ok",...}` | 无 |
| GET | `/` | 欢迎信息 | 无 |
| POST | `/api/ai/questions` | 生成面试题 | ✅ 60 次/分/IP |
| POST | `/api/ai/score` | 逐题评分 | ✅ 60 次/分/IP |
| POST | `/api/interviews` | 创建面试记录 | 无 |
| GET | `/api/interviews` | 记录列表（id 倒序） | 无 |
| GET | `/api/interviews/{id}` | 记录详情（没有返回 404） | 无 |
| DELETE | `/api/interviews/{id}` | 删除（成功 204） | 无 |
| POST | `/api/practices` | 保存一次练习（题/答/评分） | 无 |
| GET | `/api/practices` | 练习列表（新在前） | 无 |
| GET | `/api/practices/{id}` | 练习详情 | 无 |
| DELETE | `/api/practices/{id}` | 删除练习（成功 204） | 无 |

**打开接口文档**：`http://localhost:8080/docs`（Swagger UI，可直接点“Try it out”调接口）。
不需要写文档：FastAPI 根据路由、schemas 自动生成 `/docs` 和 `/openapi.json`。

---

## 4. 核心机制逐个说

### 4.1 配置：`core/config.py`（Pydantic Settings）

```python
class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")
    app_env: str = "dev"
    database_url: str = "postgresql+psycopg://..."
    llm_api_key: str = ""
    llm_base_url: str = ""
    llm_model: str = ""
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    rate_limit_enabled: bool = True
    rate_limit_per_minute: int = 60

    @property
    def llm_enabled(self) -> bool:     # 三项齐全才算开启
        return bool(self.llm_api_key and self.llm_base_url and self.llm_model)
```

- **优先级**：环境变量（compose 里传的） > `.env` 文件 > 代码默认值
- 环境变量名大小写不敏感：`llm_api_key` ↔ `LLM_API_KEY`
- **为什么集中管理**：改配置不用改代码；测试可以 `monkeypatch.setattr(settings, ...)` 临时改；生产只换 `.env`

**怎么加一个配置**：在 `Settings` 加一行带默认值的字段 → 需要的话在 `.env.example` 注释说明 → 用 `settings.新字段` 取值。

### 4.2 校验：Pydantic 怎么挡掉脏数据

```python
class QuestionRequest(BaseModel):
    job_title: str = Field(..., min_length=2, max_length=100)
    jd: str = Field(..., min_length=10)
    count: int = Field(3, ge=1, le=10)
```

发 `{"job_title":"A","jd":"太短","count":50}` → 自动 422：

```json
{"detail":[
  {"loc":["body","job_title"],"msg":"String should have at least 2 characters","type":"string_too_short"},
  {"loc":["body","jd"],"msg":"String should have at least 10 characters","type":"string_too_short"},
  {"loc":["body","count"],"msg":"Input should be less than or equal to 10","type":"less_than_equal"}
]}
```

前端 `lib/api.ts` 会把这种数组翻译成：“job_title：String should have at least 2 characters；jd：……”。

### 4.3 依赖注入：`Depends`

```python
@router.get("", response_model=list[PracticeRead])
def list_practices(session: Session = Depends(get_session)):  # ← 自动拿到会话
    ...
@router.post("/questions", dependencies=[Depends(rate_limit_for("questions"))])  # ← 请求前先检查
```

- `Depends(get_session)`：每次请求创建一个数据库会话，请求结束自动关闭
- 依赖可以**嵌套/复用**：`rate_limit_for("questions")` 返回一个函数，FastAPI 自动调用
- **为什么测试好写**：`app.dependency_overrides[get_session] = 测试会话` 就整套换掉了，不用改业务代码

### 4.4 启动与关闭：`lifespan`

```python
@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()      # 启动时：SQLModel.metadata.create_all(engine) 建表
    yield          # 应用运行期间
```

- **为什么用 lifespan 而不是模块导入时建表**：测试导入 app 时不该连生产库
- 注意：`create_all()` 只建**不存在的表**，不会改已有表（见 02 手册）

### 4.5 CORS

```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
)
```

- 浏览器"同源策略"：页面在 5173，请求 8000，端口不同 = 不同源，默认被拦
- 后端要回 `Access-Control-Allow-Origin: http://localhost:5173`，浏览器才放行
- **本项目实际走代理**（Vite / nginx 把 `/api` 转发到 8000），浏览器只访问一个源，用不到 CORS；保留它是为了直连场景

### 4.6 异常：业务异常 vs HTTP 异常

```python
# services 里：只抛业务语义
raise BusinessError("AI 服务暂时不可用：timeout")

# routers 里：翻译成 HTTP
try:
    return scoring.score_answers(...)
except BusinessError as exc:
    raise HTTPException(status_code=502, detail=str(exc)) from exc
```

| 异常 | 状态码 | 含义 |
|---|---|---|
| Pydantic 校验失败 | 422 | 你传的参数不对 |
| `HTTPException(404)` | 404 | 记录不存在 |
| `HTTPException(429)` | 429 | 请求过于频繁（带 Retry-After） |
| `BusinessError → 502` | 502 | 上游（AI）出问题，不是我的错 |
| 未捕获异常 | 500 | 代码 bug |

**为什么 502 而不是 500**：500 = 我的服务有 bug；502 = 网关/上游有问题。区分开，排错和监控才准。

### 4.7 日志

```python
logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)
logger.info("LLM 配置不完整，使用 Mock 评分")
```

- 不配 `basicConfig` 时，`logger.info` 会被默认级别（WARNING）静默丢掉——这是新手常见坑
- 看日志：`docker compose logs -f api`

---

## 5. LLM 接入（出题 + 评分）

### 5.1 出题 `services/ai.py`

```
参数 → 检查 count → 查缓存 → （无 LLM 配置→Mock）
     → 构造 messages：system 要求只输出 JSON，user 给岗位/JD/数量
     → OpenAI(api_key, base_url, timeout=30).chat.completions.create(...)
     → _parse_questions(text)
     → 写缓存 ttl=3600
```

`_parse_questions` 是容错解析：

```python
# 理想返回：{"questions": ["题1", "题2"]}
# 可能返回：```json\n{...}\n``` （代码块包裹）
# 也可能：一段说明 + JSON + 结尾话
```

解析顺序：直接 `json.loads` → 去掉 ``` 围栏再解析 → 找 `[` / `{` 截取再解析 → 逐行兜底（去掉序号前缀）→ 都不行抛 `BusinessError("AI 返回内容无法解析")`。

### 5.2 评分 `services/scoring.py`

提示词要求模型输出：

```json
{
  "total_score": 80,
  "summary": "整体评价",
  "items": [{"score": 80, "comment": "评语"}]
}
```

拿到之后**逐项校验**：

| 校验 | 代码 | 为什么 |
|---|---|---|
| 条目数一致 | `len(raw_items) != len(items)` → BusinessError | 防止模型漏题/多题 |
| 分数钳制 | `_clamp_score()` → `int(round(float(x)))` 再 `max(0, min(100, n))`，非法值归 0 | **永远不能信外部返回的数据** |
| 题目原文 | 用输入里的 `item.question` 回填，不用模型返回的 | 防模型改写题目 |
| 缺 total | 用各题平均分 | 容忍模型漏字段 |
| 缺 comment | `"（无评语）"` | 容忍 |
| 调模型异常 | 捕获任意 Exception → `BusinessError("AI 服务暂时不可用：...")` | 上游挂了变成 502，不是 500 |

### 5.3 Mock（没有密钥时的降级）

| 场景 | Mock 行为 |
|---|---|
| 出题 `job_title` 含"测试" | 返回固定的测试类题目 3 条 |
| 出题其他 | 返回固定的通用题目 |
| 评分 | `score = min(100, 40 + len(answer.strip()) // 5)`，总分取平均 |

Mock **不写缓存**（避免测试之间互相影响，也避免真实模型结果被 Mock 覆盖）。

### 5.4 换模型 / 换厂商

只改 `.env` 三项，重启 api：

```
LLM_BASE_URL=https://api.deepseek.com   # 或任意 OpenAI 兼容地址
LLM_MODEL=deepseek-flash                # 或 deepseek-v4-pro / gpt-4o-mini...
LLM_API_KEY=sk-...
```

代码里没有一处写死模型名或厂商 → 面试可讲“依赖倒置/配置外置”。

---

## 6. 限流（`core/rate_limit.py`）

```python
def rate_limit_for(scope: str):
    def dependency(request: Request) -> None:
        if not settings.rate_limit_enabled:
            return
        client_ip = request.client.host if request.client else "unknown"
        key = f"rate:{scope}:{client_ip}"
        try:
            redis = get_redis()
            current = int(redis.incr(key))    # 原子 +1
            if current == 1:
                redis.expire(key, 60)         # 第一次访问，设 60 秒过期
        except Exception:
            logger.warning("限流检查失败，放行：%s", key)
            return                            # fail-open
        if current > settings.rate_limit_per_minute:
            raise HTTPException(429, detail="请求过于频繁…", headers={"Retry-After": "60"})
    return dependency
```

**为什么用 INCR + EXPIRE 固定窗口**：实现简单、原子、够用。
**它的局限（进阶话题）**：窗口边界可能瞬时翻倍（59s 和 61s 的请求落在两个窗口）；更精确用滑动窗口/令牌桶（Redis + Lua）。
**为什么 fail-open**：限流是保护，不是核心功能；Redis 挂了宁可放行，也不能让出题/评分全挂。

**怎么用**：路由上加 `dependencies=[Depends(rate_limit_for("名字"))]`。评分和出题各自一个 scope，互不干扰。

---

## 7. 动手练习：加一个新接口

目标：`GET /api/ai/ping` → 返回 `{"message": "pong"}`

1. `schemas.py`：`class PingResponse(BaseModel): message: str`
2. `routers/ai.py`：
   ```python
   @router.get("/ping", response_model=PingResponse)
   def ping() -> PingResponse:
       return PingResponse(message="pong")
   ```
3. 不需要改 `main.py`（ai router 已挂载）
4. `tests/test_ai_api.py` 加：
   ```python
   def test_ping(client):
       assert client.get("/api/ai/ping").json() == {"message": "pong"}
   ```
5. `docker exec coach-api python -m pytest -q`（容器内 reload 后自动生效）

**验证**：浏览器打开 `http://localhost:8000/docs` → 能看到并调用 `/api/ai/ping`。

---

## 8. 常用命令

```bash
# 跑全部测试
docker exec coach-api python -m pytest -q
# 覆盖率
docker exec coach-api python -m pytest --cov=app --cov-report=term-missing
# 只跑一个文件 / 一个用例
docker exec coach-api python -m pytest tests/test_ai_api.py -v
docker exec coach-api python -m pytest tests/test_rate_limit.py -k 429
# 进容器手动调接口
docker exec -it coach-api python -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:8000/health').read().decode())"
# 看后端日志
docker compose logs -f api
```

---

## 9. 注意事项清单

- `main.py` 里**必须 import 所有模型**（`from app.models.practice import Practice  # noqa: F401`），否则表不会注册
- 新的 router 要在 `main.py` `include_router` 才会生效
- `services` 里不要 import FastAPI 的东西；HTTP 概念（HTTPException）只出现在 `routers`
- 永远不要把 `.env`、密钥写进代码/日志/响应
- AI 返回的数据（JSON、分数）必须校验范围，不要盲信
- 改表结构时 `create_all()` 不会迁移已存在的表 → 需要手工 SQL 或 Alembic
- 测试默认关闭 LLM 和限流（`conftest.py` 的 autouse fixture），需要时自己 `monkeypatch` 打开
