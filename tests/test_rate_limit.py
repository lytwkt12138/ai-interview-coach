"""限流中间件的测试。

测三件事：
1. 窗口内放行
2. 超过阈值返回 429 + Retry-After
3. Redis 挂了要"放行"（fail-open），不能因为限流组件本身把服务拖死
"""

import pytest

from app.core import rate_limit
from app.core.config import settings

PAYLOAD = {
    "job_title": "AI 全栈开发",
    "jd": "负责大模型应用的后端开发与前端联调，熟悉 FastAPI 与 Docker。",
    "items": [{"question": "Q1", "answer": "A1"}],
}


class _FakeRedis:
    def __init__(self):
        self.counts = {}
        self.expires = []

    def incr(self, key):
        self.counts[key] = self.counts.get(key, 0) + 1
        return self.counts[key]

    def expire(self, key, seconds):
        self.expires.append((key, seconds))


class _BrokenRedis:
    def incr(self, key):
        raise ConnectionError("redis is down")

    def expire(self, key, seconds):
        raise ConnectionError("redis is down")


@pytest.fixture()
def fake_redis(monkeypatch):
    fake = _FakeRedis()
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    monkeypatch.setattr(settings, "rate_limit_per_minute", 2)
    monkeypatch.setattr(rate_limit, "get_redis", lambda: fake)
    return fake


def test_allows_requests_within_limit(client, fake_redis):
    for _ in range(2):
        assert client.post("/api/ai/score", json=PAYLOAD).status_code == 200

    # 第一次访问时应设置 60 秒过期
    assert fake_redis.expires == [("rate:score:testclient", 60)]


def test_blocks_with_429_after_limit(client, fake_redis):
    client.post("/api/ai/score", json=PAYLOAD)
    client.post("/api/ai/score", json=PAYLOAD)

    response = client.post("/api/ai/score", json=PAYLOAD)

    assert response.status_code == 429
    assert response.headers["Retry-After"] == "60"
    assert "请求过于频繁" in response.json()["detail"]


def test_different_scope_has_separate_counter(client, fake_redis):
    """questions 和 score 是两组独立计数，互不影响。"""
    payload = {"job_title": "AI 全栈开发", "jd": "负责大模型应用的后端开发与前端联调，熟悉 FastAPI 与 Docker。", "count": 1}
    client.post("/api/ai/questions", json=payload)
    client.post("/api/ai/questions", json=payload)

    # questions 已到阈值，但 score 还没开始计数
    assert client.post("/api/ai/score", json=PAYLOAD).status_code == 200


def test_fails_open_when_redis_down(client, monkeypatch):
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    monkeypatch.setattr(rate_limit, "get_redis", lambda: _BrokenRedis())

    response = client.post("/api/ai/score", json=PAYLOAD)

    assert response.status_code == 200
