import pytest

from app import cache
from app.core.config import settings
from app.services import ai


# ---------- 第一组：key 的生成 ----------

def test_make_cache_key_is_stable():
    """同样的输入必须算出同样的 key，否则缓存永远不命中。"""
    k1 = cache.make_cache_key("AI 全栈开发", "负责后端开发", 2)
    k2 = cache.make_cache_key("AI 全栈开发", "负责后端开发", 2)

    assert k1 == k2
    assert k1.startswith("ai:questions:")


def test_make_cache_key_ignores_surrounding_spaces():
    """首尾空格不该影响命中（归一化）。"""
    k1 = cache.make_cache_key("AI 全栈开发", "负责后端开发", 2)
    k2 = cache.make_cache_key("  AI 全栈开发  ", "负责后端开发  \n", 2)

    assert k1 == k2


def test_make_cache_key_differs_for_different_input():
    k1 = cache.make_cache_key("AI 全栈开发", "负责后端开发", 2)
    k2 = cache.make_cache_key("AI 全栈开发", "负责前端开发", 2)

    assert k1 != k2


# ---------- 第二组：Redis 挂掉时的降级 ----------

class _BrokenRedis:
    def get(self, key):
        raise ConnectionError("redis is down")

    def set(self, *args, **kwargs):
        raise ConnectionError("redis is down")


def test_cache_get_returns_none_when_redis_down(monkeypatch):
    monkeypatch.setattr(cache, "_client", lambda: _BrokenRedis())

    assert cache.cache_get("any-key") is None


def test_cache_set_does_not_raise_when_redis_down(monkeypatch):
    monkeypatch.setattr(cache, "_client", lambda: _BrokenRedis())

    cache.cache_set("any-key", ["题1"])       # 不抛异常就算通过


# ---------- 第三组：业务层的命中/未命中 ----------

class _FakeMessage:
    content = '{"questions": ["AI 出的题"]}'


class _FakeChoice:
    message = _FakeMessage()


class _FakeResponse:
    choices = [_FakeChoice()]


class _FakeCompletions:
    def __init__(self):
        self.calls = 0

    def create(self, **kwargs):
        self.calls += 1
        return _FakeResponse()


class _FakeChat:
    def __init__(self):
        self.completions = _FakeCompletions()


class _FakeOpenAI:
    def __init__(self, **kwargs):
        self.chat = _FakeChat()


@pytest.fixture()
def fake_llm(monkeypatch):
    """打开真模型开关，但把 OpenAI 换成假货。"""
    monkeypatch.setattr(settings, "llm_api_key", "fake-key")
    monkeypatch.setattr(settings, "llm_base_url", "https://example.invalid")
    monkeypatch.setattr(settings, "llm_model", "fake-model")
    fake = _FakeOpenAI()
    monkeypatch.setattr(ai, "OpenAI", lambda **kwargs: fake)
    return fake


def test_cache_hit_skips_llm(monkeypatch, fake_llm):
    """缓存命中时，一次 LLM 都不该调用。"""
    monkeypatch.setattr(ai, "cache_get", lambda key: ["来自缓存的题"])

    def _boom(**kwargs):
        raise AssertionError("缓存命中时不该调用 LLM")

    monkeypatch.setattr(ai, "OpenAI", _boom)

    result = ai.generate_questions("AI 全栈开发", "负责后端开发", 1)

    assert result == ["来自缓存的题"]


def test_cache_miss_calls_llm_and_writes_cache(monkeypatch, fake_llm):
    """未命中时：调 LLM → 结果写回缓存（带 TTL）。"""
    written = {}

    monkeypatch.setattr(ai, "cache_get", lambda key: None)
    monkeypatch.setattr(
        ai,
        "cache_set",
        lambda key, value, ttl: written.update({"key": key, "value": value, "ttl": ttl}),
    )

    result = ai.generate_questions("AI 全栈开发", "负责后端开发", 1)

    assert result == ["AI 出的题"]
    assert written["value"] == ["AI 出的题"]
    assert written["ttl"] == ai._CACHE_TTL
class _OkRedis:
    """假 Redis：正常工作，数据存在内存字典里。"""
    def __init__(self, store):
        self.store = store

    def get(self, key):
        return self.store.get(key)


def test_cache_get_parses_stored_json(monkeypatch):
    monkeypatch.setattr(cache, "_client", lambda: _OkRedis({"k": '["题1"]'}))

    assert cache.cache_get("k") == ["题1"]


def test_cache_get_returns_none_for_missing_key(monkeypatch):
    monkeypatch.setattr(cache, "_client", lambda: _OkRedis({}))

    assert cache.cache_get("k") is None