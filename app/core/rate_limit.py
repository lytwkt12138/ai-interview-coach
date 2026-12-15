"""基于 Redis 的固定窗口限流（按客户端 IP + 接口分组）。

为什么做成 FastAPI 依赖：
- 限流是"横切关注点"，和具体业务无关
- 在路由上写 `dependencies=[Depends(rate_limit_for("score"))]` 即可，业务函数保持干净

行为约定：
- 每个 key 第一次访问时设置 60 秒过期（固定 1 分钟窗口）
- 超过阈值返回 429，并带 Retry-After: 60
- Redis 不可用时"放行"（fail-open）：限流是保护手段，不该让整个服务不可用
"""

import logging

from fastapi import HTTPException, Request, status

from app.cache import get_redis
from app.core.config import settings

logger = logging.getLogger(__name__)


def rate_limit_for(scope: str):
    """返回一个按接口分组的限流依赖。"""

    def dependency(request: Request) -> None:
        if not settings.rate_limit_enabled:
            return

        client_ip = request.client.host if request.client else "unknown"
        key = f"rate:{scope}:{client_ip}"

        try:
            redis = get_redis()
            current = int(redis.incr(key))
            if current == 1:
                redis.expire(key, 60)
        except Exception:
            logger.warning("限流检查失败（Redis 不可用？），放行请求：%s", key)
            return

        limit = settings.rate_limit_per_minute
        if current > limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"请求过于频繁，请稍后再试（每分钟最多 {limit} 次）",
                headers={"Retry-After": "60"},
            )

    return dependency
