# 模块手册 07 · 部署到百度云（手动部署指南）

> 本次没有真正部署上线——这份文档把步骤写成**照着敲就能上线**的形式。
> 服务器：百度云 BCC（云服务器），建议 **Ubuntu 22.04 / 24.04 LTS，2 核 2G 起**。

---

## 0. 上线前准备

| 准备项 | 说明 |
|---|---|
| 公网 IP | 百度云控制台 → 云服务器 BCC → 实例列表 |
| 安全组（防火墙） | 入站规则只开：**22（SSH）、80（HTTP）**，有域名后加 **443**。**不要**对公网开放 5432 / 6379 / 8000 |
| 登录方式 | 购买时设置的密码，或绑定 SSH 密钥 |
| 代码 | 仓库公开就直接 `git clone`；私有/没公开就用 `scp`/压缩包上传（见步骤 3） |
| LLM 密钥 | 想在线上用真实 AI，就要在服务器 `.env` 里填；不填则自动 Mock（也能演示） |
| 数据库密码 | **生产必须换掉默认的 `coach_dev_pwd`**（在 `.env` 里设 `POSTGRES_PASSWORD`） |

---

## 1. 登录服务器

```bash
ssh root@<你的公网IP>
# 首次连接会问 yes/no，输入 yes 再输密码
```

（Windows 用 PowerShell 自带 ssh 即可；也可用 Xshell/MobaXterm。）

---

## 2. 安装 Docker 与 Compose 插件

**官方脚本（最简单）：**

```bash
curl -fsSL https://get.docker.com | sh
systemctl enable --now docker
docker --version
docker compose version        # 需要 v2.24+（支持 compose 文件里的 !reset / !override）
```

> 国内网络慢或脚本失败时，改用阿里云镜像脚本：
> `curl -fsSL https://get.docker.com | sh -s -- --mirror Aliyun`
> 或手动 `apt-get update && apt-get install -y docker.io docker-compose-v2`（Ubuntu 22.04+ 有 `docker-compose-v2`）。

验证：

```bash
docker run --rm hello-world
```

---

## 3. 获取代码

### 方式 A：仓库公开 → 直接克隆

```bash
mkdir -p /opt && cd /opt
git clone https://github.com/ttaotao12138/ai-interview-coach.git
cd ai-interview-coach
```

> 如果以后仓库是私有的：`git clone https://<你的GitHub用户名>:<个人访问令牌>@github.com/ttaotao12138/ai-interview-coach.git`
> （或用 SSH 密钥）。个人访问令牌（PAT）在 GitHub Settings → Developer settings 生成，用后保存好不要泄露。

### 方式 B：从本地上传（不想放公开仓库时）

在你本机项目根目录：

```powershell
# 先打包（排除 node_modules 等）
tar --exclude=node_modules --exclude=.git --exclude=frontend/node_modules --exclude=frontend/dist -czf ..\coach.tar.gz .
scp ..\coach.tar.gz root@<IP>:/opt/
```

服务器上：

```bash
cd /opt && tar -xzf coach.tar.gz && mv ... ; # 解压到 ai-interview-coach 目录即可
```

---

## 4. 配置 `.env`

在服务器项目目录里：

```bash
cp .env.example .env
chmod 600 .env          # 只有 root 可读
nano .env               # 或用 vim
```

填入（示例）：

```bash
APP_ENV=prod
DATABASE_URL=postgresql+psycopg://coach:换一个强密码@db:5432/interview_coach
POSTGRES_PASSWORD=换一个强密码
LLM_API_KEY=sk-你的key
LLM_BASE_URL=https://api.deepseek.com
LLM_MODEL=deepseek-flash
```

> `compose.prod.yml` 里 `DATABASE_URL` 会用 `${POSTGRES_PASSWORD}` 自动拼，所以**可以只写 `POSTGRES_PASSWORD`**，`DATABASE_URL` 不写也行（环境变量覆盖 `.env` 里同名值在 compose 中生效）。
> ⚠️ `POSTGRES_PASSWORD` 只在 **PostgreSQL 数据卷第一次初始化**时生效。若服务器上已经有旧数据卷，要改密码需进入数据库 `ALTER USER coach PASSWORD '...'`，或清空数据卷重来（会丢数据）。

---

## 5. 启动（生产模式）

```bash
docker compose -f compose.yml -f compose.prod.yml up -d --build
```

**它比开发模式多了什么**（来自 `compose.prod.yml`）：

| 项目 | 开发模式（compose.yml） | 生产模式（+ compose.prod.yml） |
|---|---|---|
| api 源码挂载 | 挂载 `./app` 等 | **不挂载**（用镜像里的代码） |
| api 启动命令 | `uvicorn ... --reload` | `uvicorn ...`（无热重载） |
| db / redis 端口 | `0.0.0.0:5432/6379` 对宿主机公开 | **仅 `127.0.0.1`**（公网访问不到） |
| api 端口 | `8000:8000` | 仅 `127.0.0.1:8000`（外部统一走 nginx） |
| 前端端口 | 8080 | **80** |
| APP_ENV | dev | prod |

---

## 6. 验证上线

```bash
docker compose -f compose.yml -f compose.prod.yml ps        # 四个容器 healthy/Up
curl -s http://127.0.0.1/health                            # {"status":"ok",...}
curl -s http://127.0.0.1/api/practices                     # []
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1/docs   # 200
```

**浏览器访问**：

```
http://<你的公网IP>           → 出题页
http://<你的公网IP>/practice  → 答题页（刷新不 404）
http://<你的公网IP>/history   → 历史页
http://<你的公网IP>/docs      → Swagger 接口文档
```

再走一遍主流程（出题 → 答题 → 评分 → 保存 → 历史 → 删除）确认全通。

**如果公网打不开**：检查百度云**安全组**有没有放行 80 端口；`docker compose ... ps` 里 frontend 是否 Up；`docker compose ... logs frontend`。

---

## 7. 日常运维命令

```bash
# 全部用这个前缀（后面可设别名 alias dc="docker compose -f compose.yml -f compose.prod.yml"）
alias dc="docker compose -f compose.yml -f compose.prod.yml"
dc ps
dc logs -f api
dc restart api
dc down                      # 停止（数据卷保留）
dc up -d --build             # 更新代码后重建

# 看磁盘
df -h
docker system df

# 备份数据库（建议每天定时）
docker exec coach-db pg_dump -U coach interview_coach > /root/backup_$(date +%F).sql

# 恢复备份
docker exec -i coach-db psql -U coach -d interview_coach < /root/backup_2026-12-16.sql
```

**定时备份（crontab）**：

```bash
crontab -e
# 每天 03:00 备份，保留最近 7 天
0 3 * * * docker exec coach-db pg_dump -U coach interview_coach > /root/backup_$(date +\%F).sql
```

---

## 8. 更新与回滚

### 更新（代码在服务器上）

```bash
cd /opt/ai-interview-coach
git pull
docker compose -f compose.yml -f compose.prod.yml up -d --build
```

### 回滚（用镜像 tag，最稳）

如果 CI 已推送镜像到 GHCR（用户名 `ttaotao12138`，镜像名 `ai-interview-coach` 与 `ai-interview-coach-web`）：

```bash
# 服务器登录 GHCR（token 需要一个 read:packages 的 PAT，放在 secret 里不要写进命令历史）
echo "<PAT>" | docker login ghcr.io -u <你的GitHub用户名> --password-stdin

# 改 compose.prod.yml 里的 image 或命令行拉指定 tag（commit sha）后重新 up
docker pull ghcr.io/ttaotao12138/ai-interview-coach:<sha>
docker pull ghcr.io/ttaotao12138/ai-interview-coach-web:<sha>
```

或者用 git 回滚到上一个 commit 再重建：

```bash
git log --oneline -n 5
git checkout <上一个好的commit>
docker compose -f compose.yml -f compose.prod.yml up -d --build
```

---

## 9. 上线安全清单（面试也会问）

- [ ] `.env` 权限 600，不进 Git；不要把密钥贴到任何公开渠道
- [ ] 数据库/Redis/后端端口不暴露公网（`compose.prod.yml` 已绑 127.0.0.1）
- [ ] 数据库密码已换成强密码
- [ ] 安全组只开 22 / 80 / 443
- [ ] 开启自动备份（pg_dump）
- [ ] 限流已生效（默认每 IP 每分钟 60 次/接口）
- [ ] 如果绑域名：上 HTTPS（下一节）
- [ ] 可选：`ufw enable`，仅 allow 22/80/443；SSH 禁用密码登录改用密钥

---

## 10. 可选进阶：域名 + HTTPS

1. 买域名 → 备案（国内服务器需要）→ DNS 解析添加 A 记录到公网 IP
2. 服务器宿主机装 Nginx 作为 TLS 终止（或在宿主机用 Caddy 自动签证书更省事）：

```bash
apt-get install -y nginx certbot python3-certbot-nginx
# 配置 /etc/nginx/sites-available/coach：
#   server { listen 80; server_name 你的域名; location / { proxy_pass http://127.0.0.1:80; } }
# 再 certbot --nginx -d 你的域名 自动签 Let's Encrypt 证书
```

> 注意冲突：容器里的前端已占用宿主机 80 端口。做法是：把 `compose.prod.yml` 的 frontend `ports` 改成 `127.0.0.1:8080:80`，宿主机 Nginx 监听 80/443 再反代到 127.0.0.1:8080。

（没域名也可以先只用 IP:80 演示，足够面试展示。）

---

## 11. 可选进阶：CD 自动部署

在 `.github/workflows/ci.yml` 的 `build` 之后加一个 `deploy` job（思路）：

```yaml
  deploy:
    needs: build
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: appleboy/ssh-action@v1
        with:
          host: ${{ secrets.SERVER_HOST }}
          username: ${{ secrets.SERVER_USER }}
          key: ${{ secrets.SERVER_SSH_KEY }}
          script: |
            cd /opt/ai-interview-coach
            git pull
            docker compose -f compose.yml -f compose.prod.yml up -d --build
```

需要：服务器 SSH 私钥放 GitHub Secrets、`SERVER_HOST`、`SERVER_USER`，服务器安全组允许 GitHub runner 访问 22 端口（或改用拉镜像方式）。
**本次没有开启 CD**；先手动部署验证通了再考虑自动化。

---

## 12. 常见故障

| 现象 | 原因 | 解决 |
|---|---|---|
| `docker compose ...` 报 `!reset` 语法错误 | compose 版本 < 2.24 | 升级 Docker/compose 插件 |
| 浏览器打不开 IP | 安全组没开 80 | 百度云控制台 → 安全组 → 入站规则放行 TCP 80 |
| 502 Bad Gateway | api 没起来 / 不健康 | `dc ps`、`dc logs api`；等 healthcheck 通过，或 `dc up -d --force-recreate api` |
| 页面空白 | 前端镜像旧/构建失败 | `dc logs frontend`；`dc up -d --build frontend` |
| 出题/评分返回假数据 | 没配 LLM key（`.env` 缺或没重启） | 配 `.env` → `dc up -d --force-recreate api` |
| 改密码后连不上数据库 | 数据卷已用旧密码初始化 | 进库 `ALTER USER coach PASSWORD '新密码';` 或用新卷重建（丢数据） |
| `npm ci` 慢 / 拉镜像慢 | 国内网络 | npm 用 `.npmrc` 的 npmmirror（已配）；Docker 配镜像加速器 |
| 服务器内存不足（构建时被杀） | 2G 内存构建前端/node 紧张 | 临时加 swap：`fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile` |
