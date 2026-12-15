"""AI 评分业务逻辑。

设计要点：
1. 不依赖 HTTP（由路由器把 BusinessError 翻成 HTTP 状态码）。
2. 未配置 LLM 时降级为确定性 Mock，测试与 CI 不花钱、不联网。
3. 提示词强制 JSON 输出，解析后做范围校验（分数 0~100，条目数与题目数一致）。
"""

import json
import logging
import re

from openai import OpenAI

from app.core.config import settings
from app.core.exceptions import BusinessError
from app.schemas import AnswerItem, ItemScore, ScoreResponse

logger = logging.getLogger(__name__)

_SYSTEM_PROMPT = (
    "你是一名资深技术面试官。"
    "根据岗位、职位描述和候选人的回答，逐题打分（0~100 的整数）并给出简短评语。"
    '只输出 JSON，格式为 {"total_score": 0-100, "summary": "总体评价", '
    '"items": [{"score": 0-100, "comment": "评语"}]}。'
    "items 的数量和顺序必须与输入题目完全一致，不要输出任何其他文字。"
)


def _mock_score(items: list[AnswerItem]) -> ScoreResponse:
    """不调模型时的确定性评分：只要格式合法就能拿到一个分数。"""
    scored: list[ItemScore] = []
    for item in items:
        length = len(item.answer.strip())
        score = min(100, 40 + length // 5)
        scored.append(
            ItemScore(
                question=item.question,
                answer=item.answer,
                score=score,
                comment="（Mock 评分：配置 LLM 后返回真实点评）",
            )
        )
    total = round(sum(s.score for s in scored) / len(scored))
    return ScoreResponse(
        total_score=total,
        summary="（Mock 评分结果：尚未配置 LLM）",
        items=scored,
    )


def _extract_json(text: str):
    """从模型输出里抠出 JSON（兼容 ``` 代码块包裹与前后废话）。"""
    raw = text.strip()
    if raw.startswith("```"):
        raw = re.sub(r"^```[a-zA-Z]*\s*", "", raw)
        raw = re.sub(r"```\s*$", "", raw).strip()

    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        start, end = raw.find("{"), raw.rfind("}")
        if start != -1 and end > start:
            try:
                return json.loads(raw[start : end + 1])
            except json.JSONDecodeError:
                pass

    raise BusinessError("AI 返回内容无法解析为 JSON")


def _clamp_score(value: object) -> int:
    try:
        number = int(round(float(value)))
    except (TypeError, ValueError):
        return 0
    return max(0, min(100, number))


def score_answers(
    job_title: str,
    jd: str,
    items: list[AnswerItem],
) -> ScoreResponse:
    """逐题评分，返回总分、总结和每题评语。"""
    if not items:
        raise BusinessError("至少需要一道题和一个回答")

    if not settings.llm_enabled:
        logger.info("LLM 配置不完整，使用 Mock 评分")
        return _mock_score(items)

    client = OpenAI(
        api_key=settings.llm_api_key,
        base_url=settings.llm_base_url,
        timeout=60.0,
    )

    qa_text = "\n\n".join(
        f"第 {index} 题：{item.question}\n候选人的回答：{item.answer}"
        for index, item in enumerate(items, start=1)
    )
    user_prompt = f"岗位：{job_title}\n职位描述：{jd}\n\n{qa_text}\n\n请逐题评价。"

    try:
        resp = client.chat.completions.create(
            model=settings.llm_model,
            messages=[
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.3,
        )
    except Exception as exc:  # noqa: BLE001
        logger.exception("调用 LLM 评分失败")
        raise BusinessError(f"AI 服务暂时不可用：{exc}") from exc

    text = (resp.choices[0].message.content or "").strip()
    data = _extract_json(text)

    raw_items = data.get("items") if isinstance(data, dict) else None
    if not isinstance(raw_items, list) or len(raw_items) != len(items):
        raise BusinessError("AI 返回的评分条目数与题目数不一致")

    scored: list[ItemScore] = []
    for item, raw in zip(items, raw_items):
        raw = raw if isinstance(raw, dict) else {}
        comment = str(raw.get("comment", "")).strip() or "（无评语）"
        scored.append(
            ItemScore(
                question=item.question,
                answer=item.answer,
                score=_clamp_score(raw.get("score")),
                comment=comment,
            )
        )

    total_raw = data.get("total_score") if isinstance(data, dict) else None
    if total_raw is None:
        total = round(sum(s.score for s in scored) / len(scored))
    else:
        total = _clamp_score(total_raw)

    summary = str(data.get("summary", "")).strip() if isinstance(data, dict) else ""
    return ScoreResponse(
        total_score=total,
        summary=summary or "（无总结）",
        items=scored,
    )
