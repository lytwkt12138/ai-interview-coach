"""评分服务的单元测试（不经过 HTTP，直接测函数）。"""

import json
from types import SimpleNamespace

import pytest

from app.core.config import settings
from app.core.exceptions import BusinessError
from app.schemas import AnswerItem
from app.services import scoring

ITEMS = [
    AnswerItem(question="Q1", answer="回答一"),
    AnswerItem(question="Q2", answer="回答二"),
]


def _set_llm_enabled(monkeypatch):
    monkeypatch.setattr(settings, "llm_api_key", "fake-key")
    monkeypatch.setattr(settings, "llm_base_url", "http://fake")
    monkeypatch.setattr(settings, "llm_model", "fake-model")


def _fake_openai(content: str, raise_error: bool = False):
    def factory(**kwargs):
        def create(**kw):
            if raise_error:
                raise ConnectionError("network down")
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=content))]
            )

        return SimpleNamespace(
            chat=SimpleNamespace(completions=SimpleNamespace(create=create))
        )

    return factory


# ---------- Mock 路径 ----------

def test_mock_score_is_deterministic():
    result = scoring.score_answers("AI 全栈开发", "负责后端开发", ITEMS)

    assert len(result.items) == 2
    assert all(0 <= item.score <= 100 for item in result.items)
    assert result.total_score == round(sum(i.score for i in result.items) / 2)
    assert "Mock" in result.summary


def test_mock_score_scales_with_answer_length():
    short = scoring.score_answers("岗", "xxxx", [AnswerItem(question="Q", answer="短")])
    long = scoring.score_answers("岗", "xxxx", [AnswerItem(question="Q", answer="长" * 200)])

    assert short.items[0].score == 40
    assert long.items[0].score == 80
    assert short.total_score < long.total_score


def test_empty_items_raises():
    with pytest.raises(BusinessError):
        scoring.score_answers("岗", "职位描述内容", [])


# ---------- JSON 解析 ----------

def test_extract_json_plain():
    assert scoring._extract_json('{"a": 1}') == {"a": 1}


def test_extract_json_fenced():
    text = '```json\n{"a": 1}\n```'
    assert scoring._extract_json(text) == {"a": 1}


def test_extract_json_with_prose_around():
    text = '好的，结果如下：{"a": 1} 希望有帮助'
    assert scoring._extract_json(text) == {"a": 1}


def test_extract_json_invalid_raises():
    with pytest.raises(BusinessError):
        scoring._extract_json("这不是 JSON")


# ---------- 分数范围 ----------

@pytest.mark.parametrize(
    ("raw", "expected"),
    [(150, 100), (-5, 0), (88.6, 89), ("abc", 0), (None, 0), (77, 77)],
)
def test_clamp_score(raw, expected):
    assert scoring._clamp_score(raw) == expected


# ---------- 真实模型路径（用假客户端） ----------

def test_llm_path_parses_scores(monkeypatch):
    _set_llm_enabled(monkeypatch)
    content = json.dumps(
        {
            "total_score": 120,
            "summary": "整体不错",
            "items": [
                {"score": 80, "comment": "答得很清楚"},
                {"score": 70, "comment": "可以更具体"},
            ],
        },
        ensure_ascii=False,
    )
    monkeypatch.setattr(scoring, "OpenAI", _fake_openai(content))

    result = scoring.score_answers("AI 全栈开发", "负责后端开发", ITEMS)

    assert result.total_score == 100            # 超范围被钳到 100
    assert result.summary == "整体不错"
    assert [item.score for item in result.items] == [80, 70]
    assert result.items[0].comment == "答得很清楚"
    assert result.items[0].question == "Q1"     # 题目来自输入，不信任模型返回


def test_llm_path_computes_total_when_missing(monkeypatch):
    _set_llm_enabled(monkeypatch)
    content = json.dumps(
        {"summary": "还不错", "items": [{"score": 60}, {"score": 90}]}
    )
    monkeypatch.setattr(scoring, "OpenAI", _fake_openai(content))

    result = scoring.score_answers("AI 全栈开发", "负责后端开发", ITEMS)

    assert result.total_score == 75
    # 模型没给 comment 时给默认值
    assert result.items[0].comment == "（无评语）"


def test_llm_path_item_count_mismatch_raises(monkeypatch):
    _set_llm_enabled(monkeypatch)
    content = json.dumps({"items": [{"score": 60, "comment": "x"}]})
    monkeypatch.setattr(scoring, "OpenAI", _fake_openai(content))

    with pytest.raises(BusinessError):
        scoring.score_answers("AI 全栈开发", "负责后端开发", ITEMS)


def test_llm_path_invalid_json_raises(monkeypatch):
    _set_llm_enabled(monkeypatch)
    monkeypatch.setattr(scoring, "OpenAI", _fake_openai("not json at all"))

    with pytest.raises(BusinessError):
        scoring.score_answers("AI 全栈开发", "负责后端开发", ITEMS)


def test_llm_network_error_becomes_business_error(monkeypatch):
    _set_llm_enabled(monkeypatch)
    monkeypatch.setattr(scoring, "OpenAI", _fake_openai("", raise_error=True))

    with pytest.raises(BusinessError):
        scoring.score_answers("AI 全栈开发", "负责后端开发", ITEMS)
