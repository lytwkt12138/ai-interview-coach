"""缓存层：对 Redis 的薄封装。

设计原则（三句话）：
1. 缓存只是"加速"，不是"真理"——所以它出任何问题都不能影响主流程。
2. 所有读写失败都吞掉异常，返回"没命中"，让调用方自己决定怎么办。
3. 统一用 JSON 序列化：Redis 只能存字符串，不能存 Python 对象。
"""

import json
import logging
import os

import redis

logger = logging.getLogger(__name__)

# 从环境变量读地址（compose 里传的是 redis://redis:6379/0）
# 默认值给本机调试用，这样同一份代码两种环境都能跑
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")

# 连接池：连接建立一次就复用，避免每个请求都重新握手
# decode_responses=True 很关键：让 get() 返回 str，而不是 bytes
_pool = redis.ConnectionPool.from_url(REDIS_URL, decode_responses=True)


def _client() -> redis.Redis:
    """拿一个 Redis 客户端（基于共享连接池）。"""
    return redis.Redis(connection_pool=_pool)


def get_redis() -> redis.Redis:
    """对外的客户端获取入口（连接池复用）。"""
    return _client()


def cache_get(key: str):
    """读缓存。读不到、或 Redis 挂了，都返回 None。"""
    try:
        raw = _client().get(key)
        if raw is None:
            return None
        return json.loads(raw)          # 存的是 JSON 字符串，取出来还原成对象
    except Exception:
        # 注意：这里不打 exception，只打 warning——缓存失败是"预期内"的事
        logger.warning("读取缓存失败，按未命中处理：%s", key)
        return None


def cache_set(key: str, value, ttl: int = 3600) -> None:
    """写缓存。写失败就放弃，不抛异常。"""
    try:
        _client().set(
            key,
            json.dumps(value, ensure_ascii=False),   # 转成 JSON 字符串，中文不转义
            ex=ttl,                                   # 保质期（秒）
        )
    except Exception:
        logger.warning("写入缓存失败，跳过：%s", key)


def make_cache_key(job_title: str, jd: str, count: int) -> str:
    """把"这次请求的内容"压成一个指纹，当缓存 key。

    归一化 + 哈希，两个动作都不能省。
    """
    import hashlib

    raw = f"{job_title.strip()}|{jd.strip()}|{count}"     # 先去掉首尾空格再拼
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]   # 取前 16 位
    return f"ai:questions:{digest}"