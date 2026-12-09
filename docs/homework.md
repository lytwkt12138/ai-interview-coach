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

# Day 2 · 2026-12-09 —— 测试隔离与覆盖率

## A 巩固（10 分钟，每题 2~3 句话）

1. 测试为什么**不能**连开发库？说出两个具体后果。
2. `app.dependency_overrides` 是什么？为什么测试结束后必须 `clear()`？
3. 用"穿过几层"来区分：集成测试和单元测试，各自穿过了哪些层？
4. 测试里为什么必须禁用真实 LLM？不禁用会发生什么？
5. `TRUNCATE TABLE interviews RESTART IDENTITY CASCADE` 里 `RESTART IDENTITY` 有什么用？
6. 覆盖率 100% 是否等于测试质量高？举例说明为什么不是。

## B 动手（必做，跑通 + 提交）

**B1. 补 `/` 接口的测试**（当前 `main.py:30` 未覆盖）

在 `tests/test_api.py` 里加一条测试，访问 `GET /`，断言：
- 状态码 200
- 返回体里有 `message` 字段，且内容是"欢迎使用 AI 面试陪练平台"

**B2. 给解析函数补 3 个单元测试**（当前 `services/ai.py:49-61` 未覆盖）

新建 `tests/test_ai_parse.py`，直接测 `app.services.ai._parse_questions`（注意是下划线开头的内部函数，需要 import）：

| 用例 | 输入 | 期望 |
|---|---|---|
| 正常 JSON | `'{"questions": ["题1", "题2"]}'` | 返回 2 条 |
| **被代码块包裹** | `'```json\n{"questions": ["题1"]}\n```'` | 返回 1 条（会走兜底分支） |
| 纯文本列表 | `"1. 第一题\n2. 第二题"` | 返回 2 条 |

> ⚠️ 第二个用例可能暴露真实 bug：如果 `json.loads` 失败后逐行兜底把 ``` 也当成题目，那就是个需要修的问题。**先写测试看结果，再决定修不修。**

**B3. 跑覆盖率，把 TOTAL 提到 ≥ 90%**

```powershell
docker exec coach-api python -m pytest --cov=app --cov-report=term-missing -o addopts=""
```

记录三个数字：TOTAL 覆盖率、`app/main.py` 的 Cover、`app/services/ai.py` 的 Cover。

**B4. 确认隔离仍然成立**

```powershell
docker exec coach-db psql -U coach -d interview_coach -c "select count(*) from interviews;"
```

必须是 `1`。

## C 加分（选做）

**C1. 用 `monkeypatch` 伪造 OpenAI 客户端，覆盖真实调用路径**

目标：让 `services/ai.py` 的 `73-98` 行也被测到，但**不花钱、不联网**。

思路：
1. 写一个假类，它的 `.chat.completions.create()` 返回一个对象，该对象的 `.choices[0].message.content` 是一个 JSON 字符串
2. 用 `monkeypatch.setattr` 把 `app.services.ai.OpenAI` 换成返回这个假类的函数
3. 同时把 `settings.llm_api_key` 设成非空（绕过 Mock 分支）
4. 断言 `generate_questions` 返回解析后的题目

**思考题**：为什么不直接调真 API 来覆盖这段？

**C2. 观察 422 与 400 的分界**

给 `/api/ai/questions` 发一条 `count=0` 的请求，记录实际返回的状态码。

然后回答：为什么业务层里 `if count < 1: raise BusinessError` 这条分支**永远走不到**？（提示：看 `schemas.py` 里 `count` 的 `Field` 约束）

---

## 讲评安排

明天开头我会：
1. 抽查 A 部分，重点讲第 2、4、6 题
2. 看 B2 第二个用例的结果——如果兜底逻辑有问题，我们当场修
3. 讲 C1 的思考题和 C2 的分界

---

# Day 3 · （待布置）

---

# Day 3 · （待布置）
