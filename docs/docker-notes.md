# Docker 学习笔记（2026-12-03）

> 环境：Windows 11 家庭版 + Docker Desktop 29.10.1（WSL2 后端）
> 项目：`D:\second_project\ai-interview-coach`
> 本笔记记录**实际做过、验证过**的内容，不是抄文档。

---

## 一、Docker 是什么

> **Docker 把"应用 + 运行环境"打包成一个可移植的箱子，让它在任何机器上跑出一模一样的结果。**

解决的核心痛点：**"在我电脑上是好的啊"**。
你的代码依赖 Python 3.13 + fastapi 0.163.2 + uvicorn 0.54.0 + 一堆系统库——换台机器版本一差就跑不起来。Docker 把这个组合**冻结成镜像**，谁拿到都一样。

---

## 二、四个核心概念（面试必问）

| 概念 | 一句话 | 类比 |
|---|---|---|
| **镜像 image** | 只读模板，里面装好了系统和程序 | 装系统的 ISO 光盘 |
| **容器 container** | 镜像跑起来的实例，可启停删 | 用 ISO 装出来的一台机器 |
| **仓库 registry** | 存放镜像的服务（Docker Hub 等） | 应用商店 |
| **层 layer** | 镜像由多层叠加，每层只记录改动 | 千层饼，改一层不动下面 |

### 与虚拟机的区别

```
虚拟机：宿主机 → Hypervisor → 完整操作系统 → 应用      重（GB 级，启动几十秒）
容器：  宿主机 → Docker 引擎 → 共享宿主机内核 → 应用    轻（MB 级，启动毫秒级）
```

**核心一句**：容器不是"小型虚拟机"，它只是**被隔离起来的进程**。所以启动快、占资源少。

---

## 三、Dockerfile：镜像的配方

本项目实际使用的 `Dockerfile`：

```dockerfile
FROM python:3.13-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### 逐行解释

| 指令 | 作用 | 本项目的取舍 |
|---|---|---|
| `FROM python:3.13-slim` | 基础镜像 | `slim` 比完整版小 ~90%，最终镜像 247MB |
| `WORKDIR /app` | 设定容器内工作目录 | 后续命令都在此执行，相当于 `cd` |
| `COPY requirements.txt .` | **只先拷依赖清单** | ⭐ 为了层缓存（见第五节） |
| `RUN pip install ...` | 构建时执行命令 | `--no-cache-dir` 减小体积 |
| `COPY . .` | 拷全部代码 | 受 `.dockerignore` 约束 |
| `EXPOSE 8000` | 声明端口（文档性质） | 不真的开放端口 |
| `CMD [...]` | 容器启动命令 | **exec 形式**（JSON 数组） |

### 必须记住的两个细节

**1. 为什么 `--host 0.0.0.0`？**
容器内的 `127.0.0.1` 只指容器自己。必须监听 `0.0.0.0`，宿主机的 `-p` 才能把流量送进来。

**2. 为什么 `CMD` 用 JSON 数组？**
- `CMD ["uvicorn", "..."]` = **exec 形式**，进程 PID 为 1，能正确接收 `SIGTERM`（`docker stop` 才优雅退出）
- `CMD uvicorn ...` = **shell 形式**，实际是 `/bin/sh -c "uvicorn ..."`，信号传不到应用，`stop` 时会强制杀

---

## 四、常用命令速查

### 镜像相关

```bash
docker build -t 名字:标签 .      # 构建（最后那个点 = 构建上下文，不能漏）
docker images                    # 列出本地镜像
docker pull nginx:alpine         # 拉镜像
docker push 用户名/镜像:标签      # 推镜像
docker rmi 镜像名:标签           # 删镜像
docker inspect 镜像               # 看镜像/容器完整元数据（JSON）
```

### 容器相关

```bash
docker run -p 8000:8000 镜像      # 创建并启动容器
docker run --rm ...              # 停止后自动删除
docker run -d ...                # 后台运行（detached）
docker run -it ubuntu bash       # 交互式进入
docker ps                        # 运行中的容器
docker ps -a                     # 所有容器（含已停止）
docker logs 容器                 # 看输出（排错第一命令）
docker exec -it 容器 bash        # 进入容器内部
docker stop 容器 / docker rm 容器
docker stats                     # 实时资源占用
```

### 清理

```bash
docker system df            # 磁盘占用总览
docker system prune -a      # 清理无用镜像/容器/缓存（危险，先弄清再敲）
```

---

## 五、层缓存：本项目实测 1.7 秒重建

Dockerfile 的**每一行是一条独立的层**。规则：

> **这一层的输入没变 → 直接用缓存，不重复执行。**

所以顺序是：

```
COPY requirements.txt .        ← 依赖清单没变 → 命中缓存
RUN pip install ...            ← 上面的层没变 → 命中缓存，跳过安装
COPY . .                       ← 代码变了 → 只有这一层重做
```

**实测**：改了一行 `main.py` 后重新 `docker build`，全部 `CACHED`，耗时 **1.7 秒**。

**如果反过来写**（先 `COPY . .` 再 `pip install`），改任何一个字符都会导致**依赖全部重装**，构建从 2 秒变成 2 分钟。

> 面试题："你怎么优化 Docker 构建速度？" → 标准答案就是**调整 COPY 顺序，把变化频率低的放前面**。

---

## 六、`.dockerignore`

```gitignore
.git
__pycache__
*.pyc
.venv
.env
*.log
```

**作用与 `.gitignore` 同理**：`COPY . .` 会复制所有东西，包括：

- `.git` 目录（本项目几十 MB）→ 拖慢构建、泄露历史
- `__pycache__` → 无用
- **`.env`（含 API Key）→ 泄露机密！**

验证方法：`docker exec -it 容器 ls -la /app` —— 容器里应该**只有**代码和依赖清单。

---

## 七、端口映射与网络（实测细节）

```bash
docker run --rm -p 8000:8000 ai-interview-coach:v1
```

`-p 宿主机端口:容器端口`

实测日志：

```
INFO: 172.17.0.1:45762 - "GET /docs HTTP/1.1" 200 OK
```

**为什么客户端 IP 是 `172.17.0.1` 而不是 `127.0.0.1`？**

```
浏览器 → 127.0.0.1:8000 → Docker 端口映射 → 网桥 docker0 (172.17.0.1) → 容器 (172.17.0.2:8000)
```

宿主机的请求经 NAT 转发进容器，**在容器看来来源是网桥网关**。

---

## 八、国内网络：镜像加速器（实测踩坑）

**问题**：`docker build` 报

```
unexpected status from HEAD request to https://docker.m.daocloud.io/v2/...: 401 Unauthorized
```

**原因**：公共镜像站大量关停，旧的加速器失效。

**排查方法（两步，别偷懒）**：

1. 测存活：`curl -s -o NUL -w "%{http_code}" https://镜像站/v2/`
   - 返回 `401` 是**正常**的（要求 token 认证），不代表能用
2. **测实际拉取能力（关键）**：

```bash
curl -s -o NUL -w "%{http_code}" \
  -H "Accept: application/vnd.oci.image.index.v1+json" \
  https://镜像站/v2/library/python/manifests/3.13-slim
```

必须返回 **`200`** 才算可用。

**本项目实测结果（2026-12-03）**：

| 镜像站 | /v2/ | manifest | 结论 |
|---|---|---|---|
| docker.1panel.live | 200 | **200** | ✅ 可用 |
| dockerproxy.net | 200 | **200** | ✅ 可用 |
| docker.1ms.run | 401 | 401 | ❌ 不可用 |
| docker.m.daocloud.io | 401 | 401 | ❌ 已失效 |
| docker.xuanyuan.me | 超时 | — | ❌ |
| dockerpull.org | 超时 | — | ❌ |

**配置位置**：`C:\Users\<你>\.docker\daemon.json`

```json
{
  "registry-mirrors": [
    "https://docker.1panel.live",
    "https://dockerproxy.net"
  ]
}
```

改完**必须重启 Docker Desktop** 才生效；验证：

```bash
docker info
# 输出里找 Registry Mirrors: 那一段
```

---

## 九、本项目实测数据（可作为简历素材）

| 指标 | 数值 |
|---|---|
| 基础镜像 | `python:3.13-slim` |
| 最终镜像大小 | **247 MB** |
| 首次构建 | ~60 秒（含拉基础镜像） |
| 改代码后重建 | **1.7 秒**（全部命中缓存） |
| 容器启动 | ~2 秒 |
| 端口映射 | `0.0.0.0:8000->8000/tcp` |

---

## 十、明天要学的（今天没做）

- [ ] **`docker compose`**：用一个 `compose.yml` 编排 API + PostgreSQL + Redis
- [ ] **数据卷 volume**：容器删了数据不丢（数据库必需）
- [ ] **多阶段构建**：把镜像从 247MB 压到 ~80MB
- [ ] **网络**：容器之间怎么互相访问（用服务名当主机名）
- [ ] **健康检查** `HEALTHCHECK`：让编排系统知道容器活没活

---

## 十一、面试问答（今天的内容能答出来的）

**Q1：容器和虚拟机的区别？**
容器共享宿主机内核，只隔离进程；虚拟机要靠 Hypervisor 跑一整套操作系统。所以容器轻、快。

**Q2：镜像和容器的关系？**
镜像是只读模板，容器是镜像的运行实例。一个镜像可以起 N 个容器。

**Q3：Dockerfile 里 `COPY` 和 `ADD` 的区别？**
`ADD` 额外支持自动解压 tar 和远程 URL，行为不透明，**推荐一律用 `COPY`**。

**Q4：`CMD` 和 `ENTRYPOINT` 的区别？**
`ENTRYPOINT` 是固定的执行程序，`CMD` 是默认参数（`docker run` 时传的参数会覆盖 CMD）。二者常配合使用。

**Q5：为什么镜像会分层？**
复用与缓存。多个镜像可以共享基础层；修改只影响最上面的层。

**Q6：容器里的数据会丢吗？**
会。容器删除后**可写层一起消失**。持久化要用 **volume**（`docker volume create` + `-v`）。

**Q7：`-p 8000:8000` 和 `EXPOSE 8000` 有什么区别？**
`EXPOSE` 只是元数据（文档性质），真正开放端口靠 `-p` 做映射。

**Q8：容器怎么访问外网？**
默认走 bridge 网络 + NAT，和宿主机共享出口 IP。

**Q9：怎么进容器排错？**
`docker logs 容器` 看输出；`docker exec -it 容器 sh` 进内部；`docker inspect` 看配置。

**Q10：镜像为什么越小越好？**
拉取快、部署快、攻击面小。手段：`slim`/`alpine` 基础镜像、`--no-cache-dir`、多阶段构建、`.dockerignore`。

---

## 十二、今天踩的坑（都是真金白银的经验）

| 坑 | 现象 | 原因 | 解法 |
|---|---|---|---|
| 记事本存出 `Dockerfile.txt` | `failed to read dockerfile` | 记事本给无扩展名文件自动加 `.txt` | 文件名加英文双引号 `"Dockerfile"`，或保存类型选"所有文件" |
| 镜像加速器 401 | `unexpected status ... 401` | 公共镜像站已关停 | 换 `docker.1panel.live`，并用 manifest 测试验证 |
| `docker` 命令找不到 | `CommandNotFoundException` | 终端是装 Docker 之前开的，环境变量是旧的 | 开新窗口，或 `$env:Path += ";C:\Program Files\Docker\Docker\resources\bin"` |
| 容器内 127.0.0.1 连不上 | 浏览器打不开 | 容器内 `127.0.0.1` 指容器自己 | 必须 `--host 0.0.0.0` |
| 端口被占 | `port is already allocated` | 本机 uvicorn 还在跑 | 先 `Ctrl+C` 停掉本地服务 |

---

*记录于 2026-12-03 01:20 · 全部内容在实际环境中验证*
