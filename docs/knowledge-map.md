# 知识地图：7 天学到的东西（详细版）

> 每个知识点都按五段讲：**是什么 → 项目里怎么用 → 为什么这么用 → 换项目怎么用 → 例子**
> 全部来自 `ai-interview-coach` 的真实代码和真实排障。

---

# 第 0 部分：先看懂 `/docs` 这个页面

## 页面上每一块是什么

```
┌─────────────────────────────────────────────────────┐
│ AI 面试陪练平台   [0.1.0]  [OAS 3.1]      ← ① ③     │
│ /openapi.json                            ← ②       │
│                                                     │
│ ▼ ai                                    ← ④ 分组   │
│ ▼ interviews                                        │
│ ▼ default                                           │
│   ┌───────────────────────────────────┐             │
│   │ GET  /health   Health          ▼  │ ← ⑤ 接口   │
│   ├───────────────────────────────────┤             │
│   │ GET  /        Root             ▼  │             │
│   └───────────────────────────────────┘             │
│                                                     │
│ ▶ Schemas                               ← ⑥ 数据模型│
└─────────────────────────────────────────────────────┘
```

### ① 标题和版本：`AI 面试陪练平台` `0.1.0`

来自这一行代码：

```python
app = FastAPI(title="AI 面试陪练平台", version="0.1.0")
```

**你能控制它**——改这里，`/docs` 顶部就变。

### ② `/openapi.json`：机器可读的接口规范

点开它你会看到一个巨大的 JSON，里面是**所有接口的完整描述**：路径、方法、参数、请求体结构、响应结构、错误码。

**为什么重要**：

| 用途 | 说明 |
|---|---|
| 生成客户端 SDK | 拿这份 JSON 能自动生成 TypeScript/Java/Go 的调用代码 |
| 导入 Postman / Apifox | 一键生成所有接口集合，不用手写 |
| 前后端契约 | 前端不用问你"这个字段叫啥"，看文档就行 |
| 接口变更检测 | CI 里可以对比新旧 openapi.json，发现破坏性改动就报警 |

> **OAS 3.1** 那个徽标 = OpenAPI Specification 3.1，就是这份 JSON 遵循的标准版本。

### ④ 分组：`ai` / `interviews` / **`default`**

**`default` 是什么？——它是"没有打标签的接口"的收容所。**

看你的代码：

```python
# routers/ai.py
router = APIRouter(prefix="/api/ai", tags=["ai"])        ← 有 tags

# routers/interviews.py
router = APIRouter(prefix="/api/interviews", tags=["interviews"])  ← 有 tags

# main.py
@app.get("/health")      ← 没有 tags！
def health(): ...

@app.get("/")            ← 没有 tags！
def root(): ...
```

**规则：接口没有 `tags`，Swagger 就把它归到 `default` 组。**

**怎么去掉 `default` 这个丑名字？** 给它们加 tags：

```python
@app.get("/health", tags=["system"])
def health(): ...

@app.get("/", tags=["system"])
def root(): ...
```

改完刷新 `/docs`，`default` 就变成 `system` 了。

> **这一条面试真会问**："你们项目的 OpenAPI 文档怎么组织的？" → "按业务模块用 tags 分组，公共接口统一归到 system 组。"

### ⑤ 接口卡片：`GET /health  Health`

| 元素 | 来源 | 说明 |
|---|---|---|
| `GET` 蓝色标签 | `@app.get(...)` / `@router.post(...)` | HTTP 方法 |
| `/health` | 装饰器的路径参数 | 注意完整路径是 `prefix + 路径` |
| `Health` | **函数名** `health` → 自动转成标题格式 | 所以函数名要起得像英文短语 |
| 点开后 | 函数 docstring → 显示为 description | 中文说明写在这里 |

**重要发现**：`summary` 是从**函数名**来的（`health` → `Health`，`create_questions` → `Create Questions`），**不是**从 docstring 来的。docstring 会显示在卡片的描述区域。

**所以函数名不是随便起的**——它会直接变成文档标题。`def do_stuff()` 就会变成 `Do Stuff`。

### 点开一个接口，里面有什么

| 区块 | 内容 | 来源 |
|---|---|---|
| **Parameters** | 路径参数（如 `interview_id`）、查询参数、Header | 函数签名 |
| **Request body** | 请求体结构 + 示例 | Pydantic 模型（`QuestionRequest`） |
| **Responses** | 200/422/404 各自返回什么 | `response_model` + `HTTPException` |
| **Try it out** | 在网页上直接发请求 | ⭐ 这就是"可交互文档" |

**`Try it out` 的价值**：前端还没写完，你就能自己点按钮测试接口；给同事演示时不用打开 Postman。

### ⑥ Schemas：数据模型区

你项目里现在有 6 个：

```
HTTPValidationError   ← 422 的响应结构（FastAPI 自动生成）
InterviewCreate       ← 创建记录的请求体（你写的）
InterviewRead         ← 返回给前端的记录（你写的）
QuestionRequest       ← AI 出题的请求体（你写的）
QuestionResponse      ← AI 出题的响应（你写的）
ValidationError       ← 422 里单条错误的详细结构（自动生成）
```

**它们的价值**：前端看到 `InterviewCreate` 就知道必须传 `job_title / jd / resume_summary` 三个字段，各有什么长度限制——**这就是"契约"**。

---

# 第 1 部分：Git

## 1.1 三区模型（工作区 / 暂存区 / 仓库）

**是什么**：Git 把"改文件"到"进历史"拆成三步，中间的暂存区是一个"待提交篮子"。

**项目里怎么用**：

```powershell
git status              # 红色 = 改了但没进篮子；绿色 = 已进篮子
git add app/services/ai.py
git commit -m "feat: 接入 DeepSeek"
```

**为什么这么设计**：改 5 个文件时你可能只想提交 2 个（另外 3 个还没改好）。篮子让你**挑着提交**。

**换项目怎么用**：任何项目都一样。**习惯是"两看一加"**：`git status` → `git add` → `git status` 再确认。

## 1.2 分支 = 41 字节的指针

**是什么**：分支不是"复制一份代码"，而是一个文本文件，里面存着某个提交的哈希。

**项目里怎么用**：

```powershell
git switch -c feature/score      # 建分支并切过去
# ...开发...
git switch main
git merge feature/score          # 合并
git branch -d feature/score      # 用完删
```

**为什么这么设计**：因为分支极廉价，你可以**为每个小功能开一个分支**，搞砸了直接删，主线纹丝不动。

**换项目怎么用**：**永远不在 main 上直接开发大改动**。团队里 main 通常受保护，只能通过 PR 合并。

## 1.3 撤销的三个层级（最容易混）

| 命令 | 作用范围 | 场景 |
|---|---|---|
| `git restore 文件` | 工作区 ← 篮子 | 改坏了，还没 add |
| `git restore --staged 文件` | 篮子 ← 最新存档 | add 错了，想退出来 |
| `git restore --source=哈希 文件` | 工作区 ← 某个历史版本 | 想找回三天前的版本 |

**记忆法**：`restore` 只会往左退，**永远不动历史**。真正动历史的只有 `reset` / `rebase`（你还没学）。

## 1.4 fetch vs pull（面试高频）

**是什么**：

- `fetch`：只把远程的新提交下载到本地，**不动你的文件和分支**
- `pull` = `fetch` + `merge`：下载完立刻合并进当前分支

**项目里怎么用**：

```powershell
git fetch origin          # 安全：先看看远程有什么
git log --oneline --all   # 看差异
git pull                  # 确认后再合并
```

**换项目怎么用**：多人协作时，**先 fetch 看一眼再 pull** 是个好习惯——尤其在你本地有未推送的提交时，能避免意外的合并冲突。

## 1.5 原子提交

**是什么**：一次提交只做一件事。

**项目里怎么用**：你昨晚把改动拆成两个提交：

```
test: 引入 pytest 与健康检查测试，补齐容器挂载
docs: 添加项目总览、依赖关系与架构说明
```

**为什么**：出问题能精确回退；code review 看得懂；`git bisect` 定位 bug 时不被无关改动干扰。

**换项目怎么用**：如果你发现提交说明里出现了"和"字（"加了 X 和 Y"），通常就该拆成两次。

---

# 第 2 部分：Docker

## 2.1 镜像 / 容器 / 仓库 / 层

**是什么**：

| 概念 | 一句话 | 类比 |
|---|---|---|
| 镜像 | 只读模板 | ISO 光盘 |
| 容器 | 镜像跑起来的实例 | 装出来的机器 |
| 仓库 | 存镜像的地方 | 应用商店 |
| 层 | 镜像的每一层改动 | 千层饼 |

**项目里怎么用**：

```powershell
docker build -t ai-interview-coach:v1 .   # 生成镜像
docker run --rm -p 8000:8000 ai-interview-coach:v1   # 跑成容器
```

**为什么**：解决"在我电脑上是好的"——把 Python 版本、依赖版本、系统库全部冻结进镜像。

**换项目怎么用**：任何语言都能容器化。Java 用 `maven:3.9-eclipse-temurin-21`，Node 用 `node:22-alpine`，套路完全一样。

## 2.2 层缓存（本项目实测 1.7 秒重建）

**是什么**：Dockerfile 每一行是一条独立的层，**输入没变就复用缓存**。

**项目里怎么用**：

```dockerfile
COPY requirements.txt .                      # 依赖清单
RUN pip install -r requirements.txt          # 只有清单变了才重装
COPY . .                                     # 代码放最后
```

**为什么**：改一行代码时，`pip install` 那层命中缓存，**重建 1.7 秒**；如果反过来先 `COPY . .`，改一个字符就要重装依赖 2 分钟。

**换项目怎么用**：**把变化频率低的放前面**。Node 项目就是先 `COPY package*.json` 再 `npm ci`，最后 `COPY .`。

## 2.3 `.dockerignore` 与 `.gitignore` 的区别

| 文件 | 挡住谁 | 目的 |
|---|---|---|
| `.gitignore` | Git 不跟踪 | 别把 `.env`、`node_modules` 提交 |
| `.dockerignore` | 不进构建上下文 | 让镜像更小、更快，且**防止密钥进镜像** |

**项目里怎么用**：`.dockerignore` 里排除了 `.git`、`.env`、`__pycache__`。验证方法：

```powershell
docker exec coach-api ls -la /app   # 里面不应该有 .git 和 .env
```

**为什么两个都要**：Git 挡住的是"提交"，Docker 挡住的是"打进镜像"——**两个出口都要堵**。

## 2.4 端口映射与 NAT

**是什么**：`-p 8000:8000` 把宿主机的 8000 端口转发到容器的 8000。

**证据**：你容器日志里的客户端 IP 是 `172.18.0.1`（Docker 网桥网关），不是 `127.0.0.1`。

```
浏览器 → 127.0.0.1:8000 → Docker 端口映射 → 网桥 172.18.0.1 → 容器 172.18.0.2:8000
```

**为什么必须 `--host 0.0.0.0`**：容器内的 `127.0.0.1` 指容器自己，外面的请求进不来。

## 2.5 compose：服务名的 DNS

**是什么**：同一个 compose 文件里的服务，可以用**服务名当主机名**互相访问。

**项目里怎么用**：

```yaml
DATABASE_URL: postgresql+psycopg://coach:coach_dev_pwd@db:5432/interview_coach
#                                                            ↑↑ 服务名
```

**为什么**：容器重启后 IP 会变，但服务名不变。**永远不要写死容器 IP。**

**换项目怎么用**：前端连后端写 `http://api:8000`，后端连 Redis 写 `redis:6379`——同一套思路。

## 2.6 健康检查 + depends_on

**是什么**：`healthcheck` 定期执行命令判断容器是否**真的可用**；`depends_on: condition: service_healthy` 让依赖它的服务等它健康后再启动。

**项目里怎么用**：

```yaml
healthcheck:
  test: ["CMD-SHELL", "pg_isready -U coach -d interview_coach"]
  interval: 5s
depends_on:
  db:
    condition: service_healthy
```

**为什么**：**容器 Up ≠ 服务可用**。PostgreSQL 启动后还要初始化、恢复日志，那几秒连接会失败。如果不加健康检查，API 启动时会连不上库直接崩溃。

## 2.7 数据卷 volume

**是什么**：把容器的某个目录挂到宿主机的"卷"上，容器删了数据还在。

**项目里怎么用**：

```yaml
volumes:
  - pgdata:/var/lib/postgresql/data
```

**实证**：你 12-03 录的那条数据，经过关机、重启、容器被删，12-07 还能查出来。

**为什么**：**容器是一次性的**。数据库这种"有状态"的服务必须把数据放外面。

**换项目怎么用**：MySQL、MongoDB、Redis（如果要持久化）、甚至上传的文件目录，都要挂 volume。

**危险命令**：`docker compose down -v` 会连卷一起删，**数据真没了**。

## 2.8 挂载范围（开发期最容易踩的坑）

**是什么**：容器有自己的文件系统，**只有挂载的目录才和你的硬盘同步**。

**你踩过的两次**：

| 现象 | 原因 | 解法 |
|---|---|---|
| `pytest` 说 `tests/test_smoke.py` 不存在 | `tests` 目录没挂载 | 加 `- ./tests:/app/tests` |
| `pytest.ini` 不生效、warning 还在 | 配置文件没挂载 | 加 `- ./pytest.ini:/app/pytest.ini` |

**判断口诀**：`docker exec 容器 ls 路径` —— **看不到，就是没挂**。

---

# 第 3 部分：FastAPI

## 3.1 装饰器路由

**是什么**：用 `@app.get("/路径")` 把一个 Python 函数变成 HTTP 接口。

**项目里怎么用**：

```python
@app.get("/health")
def health():
    return {"status": "ok"}
```

**为什么**：函数返回值自动变成 JSON，状态码默认 200，不用手写序列化。

**换项目怎么用**：`@app.post` / `@app.put` / `@app.delete` 同理；路径里 `{id}` 表示路径参数。

## 3.2 Pydantic 校验（422 的来源）

**是什么**：把请求体声明成一个类，FastAPI 自动解析和校验。

**项目里怎么用**：

```python
class QuestionRequest(BaseModel):
    job_title: str = Field(..., min_length=2, max_length=100)
    jd: str = Field(..., min_length=10)
    count: int = Field(3, ge=1, le=10)
```

**为什么**：数据不合法时**直接返回 422，业务函数根本不会执行**——你的业务代码里永远不用写 `if not jd: raise ...`。

**你的实证**：`count=11` → 422；`jd` 只有 5 个字 → 422。

**换项目怎么用**：任何接收外部输入的地方（API、消息队列消费者、CLI 参数、配置文件）都该有"边界校验"。

## 3.3 response_model

**是什么**：声明接口返回的数据结构。

**项目里怎么用**：

```python
@router.post("", response_model=InterviewRead, status_code=201)
```

**为什么**：① 多出来的字段会被过滤（防止意外泄露内部字段，比如密码哈希）；② 自动生成文档；③ 返回数据的类型也被校验。

## 3.4 依赖注入 Depends

**是什么**：让 FastAPI 在调用你的函数前，先准备好某些资源（数据库会话、当前用户、配置）。

**项目里怎么用**：

```python
def create_interview(payload: InterviewCreate, session: Session = Depends(get_session)):
    ...
```

`get_session` 的实现：

```python
def get_session():
    with Session(engine) as session:
        yield session      # ← yield 之前：请求开始；之后：请求结束自动关闭
```

**为什么**：你不用写 `try/finally` 关连接；每个请求一个独立会话，天然并发安全；**测试时可以覆盖它**（这正是明天"数据库隔离"要用到的手段）。

**换项目怎么用**：`Depends(get_current_user)` 做鉴权、`Depends(get_redis)` 注入缓存、`Depends(get_settings)` 注入配置——同一套机制。

## 3.5 lifespan（启动/关闭钩子）

**是什么**：应用启动时执行一次、关闭时执行一次。

**项目里怎么用**：

```python
@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()      # 启动时建表
    yield          # 应用运行期间
```

**为什么**：建表、加载模型、初始化连接池这类"一次性"操作要有地方放。

**注意**：生产环境**不该用它改表结构**——那要用 Alembic 迁移。

## 3.6 HTTPException

**是什么**：抛一个带 HTTP 状态码的异常。

**项目里怎么用**：

```python
if record is None:
    raise HTTPException(status_code=404, detail="面试记录不存在")
```

**为什么**：比 `return {"error": ...}, 404` 更清晰，而且自动进文档的 Responses 区。

**注意**：`HTTPException` **只能在路由层用**，业务层不该认识它（这就是你作业 C1 的考点）。

## 3.7 TestClient（进程内调用）

**是什么**：不用启动服务器，直接把 app 交给测试客户端调用。

**项目里怎么用**：

```python
client = TestClient(app)
response = client.get("/health")
assert response.status_code == 200
```

**为什么**：不走 TCP，毫秒级，不占端口，CI 里绝对可靠。

---

# 第 4 部分：数据库

## 4.1 SQLModel 定义表

**是什么**：用 Python 类描述数据库表。

**项目里怎么用**：

```python
class Interview(SQLModel, table=True):
    __tablename__ = "interviews"
    id: int | None = Field(default=None, primary_key=True)
    job_title: str = Field(index=True, max_length=100)
```

**为什么**：类型即表结构。`max_length=100` 变成 `VARCHAR(100)`，`index=True` 变成索引，`primary_key=True` 变成 `SERIAL`。

**换项目怎么用**：SQLModel / SQLAlchemy / Tortoise ORM 思路相同——**用代码定义表，而不是手写 SQL**。

## 4.2 ORM 三连：add → commit → refresh

**是什么**：写入数据的固定套路。

```python
record = Interview(**payload.model_dump())
session.add(record)       # ① 登记（还没落库）
session.commit()          # ② 提交事务（真正 INSERT）
session.refresh(record)   # ③ 回读（拿回数据库生成的 id 和 created_at）
```

**为什么必须 refresh**：`id` 和 `created_at` 是**数据库生成的**，Python 对象里一开始是空的。不 refresh 就返回，前端会拿到 `"id": null`。

**换项目怎么用**：Django 的 `save()`、Java JPA 的 `persist + flush` 都是同一个概念。

## 4.3 那个经典坑：模型必须被 import

```python
from app.models.interview import Interview  # noqa: F401  ← 不写这行，表不会建
```

**为什么**：`SQLModel.metadata` 靠"类被导入时注册"来收集表定义。没导入 = 没注册 = `create_all()` 找不到它，**静默地什么都不建**。

**面试真会问**："SQLAlchemy 为什么建不出表？" —— 答案经常就是这个 import 缺失，或者 `Base.metadata` 用了不同实例。

## 4.4 连接串与环境

```python
engine = create_engine(
    "postgresql+psycopg://coach:coach_dev_pwd@db:5432/interview_coach",
    echo=True,           # 打印 SQL，开发期神器
    pool_pre_ping=True,  # 连接池取连接前先探活，避免拿到失效连接
)
```

**`echo=True` 的价值**：你能看到 ORM 到底生成了什么 SQL——排错和理解 ORM 都靠它。

## 4.5 数据持久化的意义

**你的实证对比**：

| 方案 | 重启服务后 |
|---|---|
| `_db = []` 内存列表 | 数据全丢 |
| PostgreSQL + volume | 数据还在（跨 4 天、跨重启、跨容器删除） |

---

# 第 5 部分：LLM 接入

## 5.1 OpenAI 兼容协议

**是什么**：绝大多数 LLM 服务商都实现 OpenAI 的接口格式，所以换厂商只改 `base_url` 和 `model`。

**项目里怎么用**：

```python
client = OpenAI(api_key=settings.llm_api_key, base_url=settings.llm_base_url)
resp = client.chat.completions.create(model=settings.llm_model, messages=[...])
```

**为什么**：**不绑定厂商**。DeepSeek 不行了换通义、换智谱，只改环境变量，代码一行不动。

**换项目怎么用**：所有 AI 应用几乎都用这套。你就是"OpenAI 兼容层"的受益者。

## 5.2 提示词要结构化输出

**是什么**：在 system prompt 里明确要求"只输出 JSON"。

```python
_SYSTEM_PROMPT = "...只输出 JSON，格式为 {\"questions\": [\"题目1\", \"题目2\"]}，不要输出任何其他文字。"
```

**为什么**：自然语言无法可靠解析。要求 JSON 后能 `json.loads()`，再校验字段。

**但必须兜底**：模型可能输出 ```json 包裹的代码块、或多说一句话。所以你的 `_parse_questions` 有"JSON 失败就逐行解析"的降级。

**换项目怎么用**：更专业的做法是让模型返回 **JSON Schema 约束的结构化输出**（`response_format`），或者用 function calling。

## 5.3 超时与异常翻译

```python
client = OpenAI(..., timeout=30.0)     # 必须设超时，否则请求会挂死
try:
    ...
except Exception as exc:
    raise BusinessError(f"AI 服务暂时不可用：{exc}") from exc
```

**为什么翻译异常**：`openai` 的异常（`APITimeoutError`、`RateLimitError`）属于第三方库。业务层不该把第三方异常直接漏给上层——**翻译成自己的业务异常，边界层再翻成 HTTP 状态码**。

`from exc` 的作用是**保留原始异常链**，traceback 里能看到根因。

## 5.4 Mock 降级（测试的基石）

```python
if not settings.llm_enabled:
    return _mock_questions(job_title, count)
```

**为什么**：

| 场景 | 真调 API 的后果 |
|---|---|
| 单元测试 | 慢、花钱、结果不确定、网络抖动就失败 |
| CI 流水线 | 每天烧钱，且 key 要放进 CI 密钥 |
| 本地离线开发 | 直接不能用 |

**降级后**：没配 key 就返回固定数据，一切照常。

**换项目怎么用**：任何外部依赖（支付、短信、邮件、第三方 API）都该有 mock/stub 开关。

## 5.5 密钥管理

```
.env           ← 真实 key，被 .gitignore + .dockerignore 挡住
.env.example   ← 模板（字段名 + 说明），进 Git
```

**验证方法**：

```powershell
git check-ignore -v .env    # 必须输出匹配规则
```

**为什么两个文件**：新人 clone 下来，看到 `.env.example` 就知道要配哪些变量；而真实 key 永远不会进仓库。

**换项目怎么用**：生产环境用密钥管理服务（AWS Secrets Manager、K8s Secret、Vault），但**"代码里不出现密钥"这条永远成立**。

---

# 第 6 部分：测试

## 6.1 pytest 三条规则

| 规则 | 例子 |
|---|---|
| 文件必须 `test_` 开头 | `test_api.py` |
| 函数必须 `test_` 开头 | `def test_health():` |
| 用 `assert` 断言 | `assert response.status_code == 200` |

**不符合前两条 = 静默跳过**（新手最常见的"我写了测试怎么没跑"）。

## 6.2 断言要断两层

```python
assert response.status_code == 200          # 状态码对
assert response.json()["status"] == "ok"    # 内容也对
```

**为什么**：接口可能返回 200 但内容是错的。**只断言状态码是假测试。**

## 6.3 pytest.ini 的作用

```ini
[pytest]
testpaths = tests
addopts = -q
filterwarnings = ignore:...
```

| 配置 | 作用 |
|---|---|
| `testpaths` | 只敲 `pytest` 就跑 tests 目录 |
| `addopts` | 默认参数 |
| `filterwarnings` | 精确过滤第三方噪音（**慎用**，别掩盖自己的问题） |

## 6.4 测试金字塔（明天要用的概念）

```
        ╱╲          E2E（Playwright）：几个，测关键用户流程，慢但真实
       ╱──╲
      ╱    ╲        集成测试（TestClient + DB）：几十个，测接口契约
     ╱──────╲
    ╱        ╲      单元测试（纯函数）：几百个，快、隔离、精确
   ╱──────────╲
```

**原则**：**越往下越多、越快**。倒三角形的项目（全是 E2E）跑一次要半小时，没人愿意跑。

---

# 第 7 部分：提炼出的 8 条通用工程原则

这 8 条比任何命令都值钱，**换语言、换框架都成立**：

| # | 原则 | 你的项目里的体现 |
|---|---|---|
| 1 | **分层，依赖单向** | `main → routers → services → schemas`，反向就循环导入 |
| 2 | **边界校验，内部信任** | Pydantic 在入口挡住 422；业务代码不写 `if not x` |
| 3 | **业务不依赖框架** | `services/ai.py` 里没有 `request`、没有 `HTTPException` |
| 4 | **配置外置** | 全部走环境变量，代码里零硬编码 |
| 5 | **外部依赖必须可降级** | LLM 没配 key 就走 Mock |
| 6 | **有状态的东西放外面** | 数据库用 volume，容器随便删 |
| 7 | **一次提交一件事** | `test:` 和 `docs:` 分开 |
| 8 | **先能观测，再谈优化** | `echo=True` 看 SQL、`docker logs` 看输出、`/health` 探活 |

---

# 第 8 部分：一页速查

```powershell
# 日常
docker compose up -d                 # 起服务
docker compose ps                    # 看状态
docker compose logs -f api           # 跟日志
docker exec -it coach-db psql -U coach -d interview_coach   # 进库
docker exec coach-api python -m pytest                       # 跑测试

# Git
git status → git add . → git status → git commit -m "type: 说明" → git push

# 改了依赖 / 改了 Dockerfile
docker compose up -d --build

# 改了挂载 / .env / compose
docker compose up -d --force-recreate api

# 改代码（app/ 已挂载）
直接改，--reload 自动生效
```

---

*记录于 2026-12-08 · 所有例子都来自本项目的真实代码*
