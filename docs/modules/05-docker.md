# 模块手册 05 · Docker / Compose / Nginx

> 对应文件：`Dockerfile`（后端）、`frontend/Dockerfile`、`frontend/nginx.conf`、`compose.yml`
> 一句话：**四个容器（db / redis / api / frontend）一条命令启动；浏览器只访问 8080，nginx 把 `/api` 转发给后端。**

---

## 1. 四个容器

| 服务名 | 容器名 | 镜像 / 构建 | 端口映射 | 数据卷 | 健康检查 |
|---|---|---|---|---|---|
| `db` | coach-db | postgres:16-alpine | 5432:5432 | `pgdata:/var/lib/postgresql/data` | `pg_isready` |
| `redis` | coach-redis | redis:7-alpine | 6379:6379 | `redisdata:/data` | `redis-cli ping` |
| `api` | coach-api | `build: .` | 8000:8000 | 源码挂载（开发热重载） | `GET /health` |
| `frontend` | coach-web | `build: ./frontend` | **8080:80** | 无 | 无 |

**依赖关系（“先起谁”）**：

```
db (healthy) ──► api (healthy) ──► frontend
redis ─────────▲（api 依赖 redis 的启动，但不依赖它健康 —— 缓存挂了服务照跑）
```

- `depends_on: condition: service_healthy`：db 健康了才启动 api
- api **不** `condition: service_healthy` 依赖 redis → 故意如此：Redis 挂了 api 仍能起、只是缓存/限流失效（降级设计）

**关键环境变量**（compose.yml 里）：

```yaml
api:
  environment:
    DATABASE_URL: postgresql+psycopg://coach:coach_dev_pwd@db:5432/interview_coach
    REDIS_URL: redis://redis:6379/0
  env_file:
    - path: .env
      required: false        # 没有 .env 也能启动（LLM 自动 Mock）
```

> 容器之间用**服务名**当主机名：`db`、`redis`（不是 localhost）。

---

## 2. 启动 / 停止命令

```bash
docker compose up -d --build       # 启动（构建镜像）全部服务
docker compose up -d db redis api  # 只起后端三件套（本地开发常用）
docker compose ps                  # 状态
docker compose logs -f api         # 跟踪日志
docker compose down                # 停止并删容器（数据卷保留）
docker compose down -v             # ⚠️ 连数据卷一起删（数据库清空）
docker compose up -d --build api   # 只重建 api
docker compose up -d --force-recreate api   # 强制重建容器（改了挂载/环境变量）
docker compose config --quiet      # 校验 compose 文件语法
```

---

## 3. 后端 Dockerfile

```dockerfile
FROM python:3.13-slim
WORKDIR /app

# 国内加速：清华 PyPI 镜像（可 --build-arg 切回官方）
ARG PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple
COPY requirements.txt .
RUN pip install -r requirements.txt --index-url ${PIP_INDEX_URL} --timeout 60 --retries 5

COPY . .
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

**两个要点：**

| 做法 | 为什么 |
|---|---|
| 先 COPY `requirements.txt` 装依赖，再 COPY 代码 | 改代码时依赖层命中缓存，重建只要几秒 |
| `.dockerignore` 排除 `.env`、`__pycache__`、`tests` 等 | 镜像不含敏感文件；构建上下文更小 |

**开发模式下的挂载**（compose.yml）：`./app:/app/app`、`./tests:/app/tests`、`./pytest.ini:/app/pytest.ini` + 启动命令带 `--reload` → 改 `.py` 自动重启。**生产部署时不要用挂载和 `--reload`**（见 07 手册）。

---

## 4. 前端 Dockerfile（多阶段构建）

```dockerfile
# 阶段 1：构建
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
RUN npm run build               # 产物在 /app/dist

# 阶段 2：只带产物 + nginx
FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

**为什么多阶段**：最终镜像只有 nginx + 几个静态文件（约 50MB），**不含 node、node_modules、源码**。构建层的产物用完即扔。

**`.dockerignore`（frontend）**：`node_modules dist .vite *.log e2e playwright-report test-results playwright.config.ts` —— 它们不进构建上下文。

---

## 5. Nginx 配置（`frontend/nginx.conf`）

```nginx
server {
    listen 80;
    root /usr/share/nginx/html;
    index index.html;

    # ① SPA 路由回退
    location / {
        try_files $uri $uri/ /index.html;
    }

    # ② /api 反代到后端容器
    location /api/ {
        proxy_pass http://api:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 60s;          # AI 评分可能慢，给足超时
    }

    # ③ 接口文档和健康检查也代理过去
    location = /docs { proxy_pass http://api:8000/docs; ... }
    location /docs/ { proxy_pass http://api:8000/docs/; ... }
    location = /openapi.json { proxy_pass http://api:8000/openapi.json; ... }
    location = /health { proxy_pass http://api:8000/health; ... }
}
```

| 规则 | 解决什么 |
|---|---|
| `try_files ... /index.html` | 刷新 `/history` 时磁盘上没有该文件 → 返回 `index.html`，由 React Router 接管，不 404 |
| `location /api/` + `proxy_pass http://api:8000` | 浏览器只访问 8080 一个源 → 无跨域；`api` 是 compose 服务名，Docker 内网 DNS 能解析 |
| `proxy_read_timeout 60s` | AI 评分要几秒到十几秒，默认 60s 足够 |
| `location = /docs` | 演示时从 `8080/docs` 就能打开 Swagger |

> **开发期**（Vite）做的是同一件事：`vite.config.ts` 里 `server.proxy["/api"] = http://127.0.0.1:8000`。

---

## 6. 数据卷（数据为什么不会丢）

```yaml
volumes:
  pgdata:
  redisdata:
```

- 卷（volume）= Docker 管理的持久化磁盘，**和容器生命周期分开**：`docker compose down` 删容器但保留卷
- 只有 `docker compose down -v` 才会删卷
- `docker volume ls` 看全部；`docker volume inspect ai-interview-coach_pgdata` 看挂载点
- Redis 开了 AOF（`--appendonly yes`），限流计数和缓存能保留

---

## 7. 常见故障排查（速查）

| 现象 | 原因 | 解决 |
|---|---|---|
| `coach-api` 一直 `unhealthy` / 刚起就退出 | 启动时 db 还没就绪（lifespan 建表连库失败） | `docker compose up -d --force-recreate api`，或看 `logs api` |
| `port is already allocated` | 宿主机端口被占（常见 5432 本地 PG） | 停本地 PG，或改 compose 端口映射左侧 |
| 改代码后容器还是旧代码 | 镜像没重建（生产） | `docker compose up -d --build <服务>` |
| 改 env/compose 后没生效 | 容器没重建 | `--force-recreate` |
| 页面 404 / 刷新 404 | nginx 没配 `try_files` | 检查 `frontend/nginx.conf` |
| 接口 502 | 后端没起来 / 反代目标写错 | `docker compose ps`、`logs api`；确认 `proxy_pass http://api:8000` |
| `docker compose up` 提示 `.env` 不存在 | 老版本 compose 不支持 `required: false` | 升级 Docker Desktop；或 `cp .env.example .env` |
| Docker Hub 拉镜像超时 | 网络 | 用镜像加速器（Docker Desktop → Settings → Docker Engine 配 `registry-mirrors`） |
| Windows `netsh` 查端口 | 某些端口被系统保留 | `netsh int ipv4 show excludedportrange protocol=tcp` → 换端口（CI 里 15432 就是这么定的） |

**排错顺序（通用）**：`docker compose ps` 看谁没起来 → `docker compose logs <服务>` 看报错 → 进容器验证（`docker exec -it coach-api bash`）→ 再看挂载/端口/环境变量。

---

## 8. 面试可讲的一句话

> "我用 Docker Compose 编排了四个服务：PostgreSQL、Redis、FastAPI 和 nginx 托管的前端。前端用多阶段构建，只把 dist 拷进 nginx 镜像；后端用依赖分层加速缓存。浏览器只访问 8080，由 nginx 把 /api 反代到后端，同源无跨域；数据和缓存用命名卷持久化，`down` 不丢数据。"

---

## 9. 命令速查

```bash
docker compose ps
docker compose logs -f api
docker compose up -d --build [服务名]
docker compose up -d --force-recreate api
docker compose down [-v]
docker compose exec api bash
docker compose exec db psql -U coach -d interview_coach
docker compose exec redis redis-cli
docker images | grep interview
docker volume ls
```
