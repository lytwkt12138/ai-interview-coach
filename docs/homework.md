# 每日作业记录

> 规则：每天课程结束后布置，第二天开头 3~5 分钟讲评。
> 原则：**作业必须有"可验证的产出"**——能跑通的命令、能看到的输出、能提交的代码。

---

## 作业结构（每天都是这三层）

| 层级 | 内容 | 耗时 | 是否必做 |
|---|---|---|---|
| **A 巩固** | 概念简答题，检验"懂没懂" | 10 分钟 | 必做 |
| **B 动手** | 小改动，必须跑通并提交 | 20 分钟 | 必做 |
| **C 加分** | 挑战题，做不出来不扣分 | 10~20 分钟 | 选做 |

**提交方式**：`git add` → `git commit -m "hw: 第N天作业"` → `git push`

---

# Day 1 · 2026-12-03 —— 项目分层

## A 巩固（10 分钟，每题 2~3 句话）

1. `app/routers/ai.py` 里为什么不直接写"怎么生成题目"的业务逻辑？
2. 为什么 `app/schemas.py` 里不能 `from app.routers import ...`？（提示：想想"循环"）
3. 什么情况下你会**新建一个文件**，而不是往现有文件里加代码？说出你的判断标准。
4. 在 `app\` 目录里启动 uvicorn，为什么会报 `ModuleNotFoundError`？
5. `services/ai.py` 里的函数没有 `request`、没有 `HTTPException`，这样做的好处是什么？

## B 动手（必做，跑通 + 提交）

> 前提：课堂上已经完成 `app/services/ai.py`、`app/routers/ai.py`，并挂到 `main.py`。

**B1. 加一个探针接口**
在 `app/routers/ai.py` 里新增：

```
GET /api/ai/ping  →  返回 {"status": "ok", "module": "ai"}
```

要求：**仍然只写 4 行以内**，不放业务逻辑。

**B2. 让业务层有分支**
修改 `app/services/ai.py` 的 `generate_questions`：

- 如果 `job_title` 里包含 `"测试"` 二字 → 返回测试类题目（如"你如何设计一个接口自动化测试框架？"）
- 否则 → 返回原来的开发类题目

要求：**这个判断写在 service 里，不能写在 router 里。**

**B3. 验证边界**
在 `/docs` 里逐一验证并把结果记下来：

| 请求 | 期望状态码 | 实际状态码 |
|---|---|---|
| `count=1` | 200 | |
| `count=10` | 200 | |
| `count=11` | 422 | |
| `jd` 只有 5 个字 | 422 | |
| `job_title` 为空 | 422 | |

**B4. 证明"业务层不依赖 HTTP"（这条最重要）**

关掉 uvicorn，然后在终端直接跑：

```powershell
python -c "from app.services.ai import generate_questions; print(generate_questions('测试开发工程师', '负责自动化测试体系建设', 2))"
```

**能打印出测试类题目，就说明业务逻辑可以脱离 Web 单独运行**——这正是分层的价值，也是后面写单元测试的基础。

## C 加分（选做）

**C1. 业务层抛异常，HTTP 层做翻译**

1. 在 `services/ai.py` 里：如果 `count < 1`，抛 `ValueError("count 必须大于 0")`
2. 在 `routers/ai.py` 里：捕获这个 `ValueError`，转成 `HTTPException(status_code=400, detail=str(e))`
3. 验证：`count=0` 应该返回 **400**（不是 422，因为 422 是 Pydantic 在进入函数前就拦掉了）

**思考题**：为什么业务层不该直接 `raise HTTPException`？
（提示：如果这个函数将来被"定时任务"或"CLI 脚本"调用，它不该知道什么是 HTTP。）

---

## 讲评安排

明天开头我会：
1. 抽查 A 部分的答案，重点讲第 2 题和第 5 题
2. 看你的 B4 输出
3. 讲解 C1 的思考题

---

# Day 2 · （待布置）

---

# Day 3 · （待布置）
