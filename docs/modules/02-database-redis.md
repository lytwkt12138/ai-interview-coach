# 模块手册 02 · 数据库（PostgreSQL）与 Redis

> 对应文件：`app/db.py`、`app/models/`、`app/cache.py`、`app/core/rate_limit.py`、`compose.yml`、`tests/conftest.py`

---

## 一、PostgreSQL：存练习数据

### 1.1 连接怎样建立

```python
# app/db.py
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql+psycopg://coach:coach_dev_pwd@localhost:5432/interview_coach")
engine = create_engine(DATABASE_URL, echo=True, pool_pre_ping=True)

def init_db():
    SQLModel.metadata.create_all(engine)

def get_session():
    with Session(engine) as session:
        yield session
```

读法拆开看：
- `postgresql+psycopg://` = 用 **psycopg 3** 驱动连 PostgreSQL
- `coach:coach_dev_pwd` = 用户名:密码（**仅本地开发**，生产一定要换强密码）
- `@db:5432` = 容器内部主机名 `db` + 端口 5432（宿主机上直接连才用 `localhost:5432`）
- `create_engine(..., pool_pre_ping=True)` = 从连接池取连接前先探活，防数据库重启后拿到死连接
- `echo=True` = 打印执行的 SQL（学习时很有用；生产会关）

### 1.2 两张表（SQLModel）

```python
# app/models/interview.py
class Interview(SQLModel, table=True):
    __tablename__ = "interviews"
    id: int | None = Field(default=None, primary_key=True)
    job_title: str = Field(index=True, max_length=100)
    jd: str
    resume_summary: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
```

```python
# app/models/practice.py
class Practice(SQLModel, table=True):
    __tablename__ = "practices"
    id: int | None = Field(default=None, primary_key=True)
    job_title: str = Field(index=True, max_length=100)
    jd: str
    items: list[dict[str, Any]] = Field(sa_column=Column(JSON))   # 每项 {question,answer,score,comment}
    total_score: int = Field(default=0, ge=0, le=100)
    summary: str = ""
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
```

**两个小知识（面试常问）：**
- `index=True`：给 `job_title` 建索引。以后按岗位查询（`WHERE job_title = ...`）能快很多
- `JSON` 列：PostgreSQL 的 `json` 类型。为什么用它：一次练习的“题+答+分+评语”是**一组整体数据**，用 JSON 最直观；代价是 SQL 不好按“每题分数”单独查——需要那样查时才拆子表

**时间**：`datetime.now(timezone.utc)` 带时区；前端用 `Intl.DateTimeFormat` 转成本地时间显示。

### 1.3 ORM 基本操作（SQLModel / SQLAlchemy 风格）

```python
# 创建
record = Practice(job_title=..., jd=..., items=..., total_score=80, summary="...")
session.add(record)          # 加入会话（尚未写库）
session.commit()             # 提交事务（此刻写库）
session.refresh(record)      # 从库里回读（拿到自增 id）

# 查列表（倒序）
statement = select(Practice).order_by(Practice.id.desc())
list(session.exec(statement).all())

# 查单条
record = session.get(Practice, 1)     # 没有返回 None

# 删除
session.delete(record)
session.commit()
```

**“会话”是什么**：一次数据库事务的工作区。`with Session(engine) as session` 结束时会自动 rollback 未提交的修改 / 关闭连接。

### 1.4 测试库隔离（本项目关键做法）

| | 开发库 | 测试库 |
|---|---|---|
| 库名 | `interview_coach` | `interview_coach_test` |
| 用途 | 你平时用 | pytest 用 |
| 谁在用 | 容器 api（`DATABASE_URL`） | `conftest.py` 的 `test_engine` |

```python
# tests/conftest.py（要点）
TestClient(app) 不触发 lifespan 建表；
create_tables fixture 用 test_engine 建表，测试结束 drop_all；
clean_tables：每个测试前 TRUNCATE TABLE interviews, practices RESTART IDENTITY CASCADE；
client fixture：
    app.dependency_overrides[get_session] = get_test_session
    yield TestClient(app)
    app.dependency_overrides.clear()
```

- `RESTART IDENTITY`：清表并把自增 id 从 1 重新开始（测试可断言 `id == 1`）
- `CASCADE`：有外键关联时连带清
- `dependency_overrides`：把 FastAPI 依赖替换成测试会话，**不改业务代码一行**
- 测试连的是同一个 PostgreSQL 容器里的另一个库；CI 里是服务容器里的 `interview_coach_test`

### 1.5 手动查看数据库

```bash
# 进入 psql
docker exec -it coach-db psql -U coach -d interview_coach

# 常用命令（psql 内）
\dt                      # 列出表
\d practices             # 看表结构
SELECT id, job_title, total_score FROM practices ORDER BY id DESC;
SELECT COUNT(*) FROM practices;
SELECT id, job_title, created_at FROM interviews;
\q                       # 退出
```

**也可以**（不用进容器）：

```bash
# 一条命令查
docker exec coach-db psql -U coach -d interview_coach -c "SELECT id, job_title, total_score FROM practices;"
```

### 1.6 注意事项

- **`create_all()` 不迁移**：如果给 `Practice` 加了一列，老表不会自动加。需要手动 `ALTER TABLE ...` 或引入 Alembic
  - 本项目实际做法：**只新增表**（`practices` 是新建的，没改 `interviews`）
- 表结构一改，测试库要重建（`drop_all` 只在测试会话结束时做）
- 连接串里的密码是开发用的，**上线要改强密码，且放 `.env` 不进 Git**
- `echo=True` 打印 SQL 很吵，生产应关掉

---

## 二、Redis：缓存 + 限流

### 2.1 连接

```python
# app/cache.py
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
_pool = redis.ConnectionPool.from_url(REDIS_URL, decode_responses=True)

def _client() -> redis.Redis:
    return redis.Redis(connection_pool=_pool)

def get_redis() -> redis.Redis:      # 给限流模块用
    return _client()
```

- `decode_responses=True`：读出来直接是 `str`，不用自己 `.decode()`
- 连接池：多个请求复用连接，不重复建连
- 容器里 `REDIS_URL=redis://redis:6379/0`（服务名 `redis`，db 0）

### 2.2 用法一：Cache-Aside 缓存

**什么是 Cache-Aside**：先查缓存，命中就返回；没命中查“源头”（这里是大模型），顺手写回缓存。

```python
key = make_cache_key(job_title, jd, count)   # "ai:questions:" + sha256前16位
cached = cache_get(key)                        # 命中 → list；未命中 → None
if cached is None:
    questions = 调模型...
    cache_set(key, questions, ttl=_CACHE_TTL)  # ttl=3600 秒
```

**三个设计细节：**

| 细节 | 为什么 |
|---|---|
| key 用 `sha256(标准化后字符串)[:16]` | 同内容 → 同 key；JD 很长不怕超长键名；不暴露原文 |
| TTL 1 小时 | 岗位内容可能更新，且控制内存；过期自动清 |
| 读/写异常都被吞掉（返回 None / 忽略） | **缓存只是加速**；Redis 挂了要能继续工作（重新调模型） |

**为什么 Mock 模式不写缓存**：测试/CI 里返回的是假题，写进缓存会污染之后真实调用；而且 `llm_enabled=False` 时返回也是确定的，缓存没价值。

### 2.3 用法二：固定窗口限流

见 `01-backend.md` 第 6 节。Redis 的 `INCR` 是**原子自增**（并发安全），第一次计数时 `EXPIRE 60` 建立 1 分钟窗口。

```python
current = redis.incr(f"rate:{scope}:{ip}")
if current == 1:
    redis.expire(key, 60)
if current > settings.rate_limit_per_minute:
    → 429 + Retry-After: 60
```

### 2.4 常用调试命令

```bash
# 进入 redis-cli
docker exec -it coach-redis redis-cli

# 常用
KEYS ai:questions:*         # 看缓存键（生产少用 KEYS，演示可以）
GET ai:questions:<hash>     # 看缓存值（JSON 字符串）
TTL ai:questions:<hash>     # 剩余过期秒数
GET rate:score:172.18.0.1   # 当前限流计数
DEL ai:questions:<hash>     # 删一个缓存
FLUSHDB                     # ⚠️ 清空当前库（全部缓存与计数）
```

> `redis-cli` 在容器里；`docker compose exec redis redis-cli KEYS "*"` 也可以。

### 2.5 缓存/限流常见坑

| 坑 | 说明 | 本项目的对策 |
|---|---|---|
| 缓存穿透 | 查不存在的 key 每次都打到后端 | （场景不适用，可提）可存空值/布隆过滤器 |
| 缓存击穿 | 热点 key 过期瞬间大量并发打到模型 | 可加过期时间抖动；当前 TTL 固定 |
| 缓存雪崩 | 大量 key 同时过期 | TTL 加随机值；当前非关键 |
| Redis 挂了 | 缓存读失败、限流失败 | 缓存→当未命中；限流→放行。**服务不挂** |
| 限流窗口边界 | 固定窗口临界可瞬时翻倍 | 知道即可，升级用滑动窗口/令牌桶（Lua） |
| 测试连真实 Redis | 测试会写脏数据到真实库 | 测试里 `monkeypatch` 假客户端 / 关限流 |

---

## 三、什么时候该学 Alembic（下一步）

现在 `create_all()` 能撑住“只新增表”。一旦要改已有表（加列、改类型），就需要迁移工具，如 Alembic：

```bash
pip install alembic
alembic init migrations
# 配置 sqlalchemy.url → 生成版本脚本 → alembic upgrade head
```

好处：版本化 SQL、可回滚、部署时自动迁移、多人协作不冲突。

---

## 四、命令速查

```bash
# 数据库
docker exec -it coach-db psql -U coach -d interview_coach
docker exec coach-db psql -U coach -d interview_coach -c "SELECT COUNT(*) FROM practices;"
docker exec coach-db psql -U coach -d interview_coach -c "\d practices"

# Redis
docker exec -it coach-redis redis-cli
docker exec coach-redis redis-cli KEYS "ai:questions:*"
docker exec coach-redis redis-cli GET "rate:score:testclient"

# 重置全部数据
docker compose down -v && docker compose up -d --build
```
