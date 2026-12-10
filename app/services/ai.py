"""AI 出题业务逻辑。

设计要点：
1. 业务层不认识 HTTP、不认识请求对象——只接收参数、返回结果。
2. LLM 配置不完整时自动降级 Mock，保证测试和 CI 不依赖网络、不花钱。
3. 提示词要求模型返回 JSON，解析失败有逐行兜底。
"""

import json
import logging
import re

from openai import OpenAI

from app.core.config import settings

logger = logging.getLogger(__name__)

from app.cache import cache_get, cache_set, make_cache_key


class BusinessError(ValueError):
    """业务层自己的异常类型，不依赖任何 Web 框架。"""


_SYSTEM_PROMPT = (
    "你是一名资深技术面试官。"
    "根据用户给的岗位和职位描述，生成有针对性的面试题。"
    '只输出 JSON，格式为 {"questions": ["题目1", "题目2"]}，不要输出任何其他文字。'
)

_MOCK_DEV = [
    "{job} 的核心职责是什么？",
    "你如何设计高并发下的接口？",
    "讲一个你解决过的最难的技术问题。",
]

_MOCK_TEST = [
    "你如何设计一个接口自动化测试框架？",
    "pytest 的 fixture 作用域有几种？怎么选？",
    "页面元素频繁变动时，你的 E2E 用例怎么维护？",
]

# 缓存保质期：1 小时（秒）
_CACHE_TTL = 3600

def _mock_questions(job_title: str, count: int) -> list[str]:
    pool = _MOCK_TEST if "测试" in job_title else _MOCK_DEV
    return [q.format(job=job_title) for q in pool[:count]]


_LEADING_MARK = re.compile(r"^\s*(?:[-*•]|\d+[.、)])\s*")


def _parse_questions(text: str, count: int) -> list[str]:
    """尽量从模型输出里解析出题目列表。

    三层兜底：
    1. 直接当 JSON 解析
    2. 去掉 ``` 代码块包裹后再解析
    3. 逐行兜底（过滤代码块标记、去掉序号前缀）
    """
    raw = text.strip()

    # 模型最常见的坏习惯：把 JSON 包进 ```json ... ```
    if raw.startswith("```"):
        raw = re.sub(r"^```[a-zA-Z]*\s*", "", raw)
        raw = re.sub(r"```\s*$", "", raw).strip()

    data = None
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        logger.warning("模型输出不是合法 JSON，改用逐行解析：%s", text[:200])

    if isinstance(data, dict) and isinstance(data.get("questions"), list):
        items = [str(x).strip() for x in data["questions"] if str(x).strip()]
        if items:
            return items[:count]

    if isinstance(data, list):
        items = [str(x).strip() for x in data if str(x).strip()]
        if items:
            return items[:count]

    # 逐行兜底：去掉 "1. " / "- " 这类前缀，跳过 ``` 标记行
    lines = []
    for line in raw.splitlines():
        cleaned = _LEADING_MARK.sub("", line).strip()
        if cleaned and not cleaned.startswith("```"):
            lines.append(cleaned)
    return lines[:count]

def generate_questions(job_title: str, jd: str, count: int = 3) -> list[str]:
    """根据岗位和 JD 生成面试题（带缓存）。"""
    if count < 1:
        raise BusinessError("count 必须大于 0")

    # Mock 模式不写缓存：假数据不耗时，且避免测试之间串数据
    if not settings.llm_enabled:
        logger.info("LLM 配置不完整，使用 Mock 数据")
        return _mock_questions(job_title, count)

    # ---------- ① 先查柜子 ----------
    cache_key = make_cache_key(job_title, jd, count)
    cached = cache_get(cache_key)
    if cached is not None:
        logger.info("缓存命中：%s", cache_key)
        return cached

    # ---------- ② 柜子里没有 → 问 AI ----------
    logger.info("缓存未命中，调用 LLM：%s", cache_key)
    client = OpenAI(
        api_key=settings.llm_api_key,
        base_url=settings.llm_base_url,
        timeout=30.0,
    )

    user_prompt = f"岗位：{job_title}\n职位描述：{jd}\n请生成 {count} 道面试题。"

    try:
        resp = client.chat.completions.create(
            model=settings.llm_model,
            messages=[
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.7,
        )
    except Exception as exc:  # noqa: BLE001
        logger.exception("调用 LLM 失败")
        raise BusinessError(f"AI 服务暂时不可用：{exc}") from exc

    text = (resp.choices[0].message.content or "").strip()
    questions = _parse_questions(text, count)
    if not questions:
        raise BusinessError("AI 返回内容为空")

    # ---------- ③ 把答案抄进柜子 ----------
    cache_set(cache_key, questions, ttl=_CACHE_TTL)
    return questions