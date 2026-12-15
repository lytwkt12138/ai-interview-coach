import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.db import init_db
from app.models.interview import Interview  # noqa: F401  ← 必须导入！
from app.models.practice import Practice  # noqa: F401  ← 必须导入！
from app.routers import ai, interviews, practices

# 配置根 logger：否则我们自己写的 logger.info 会被默认的 WARNING 级别静默丢弃
logging.basicConfig(
    level=logging.INFO,
    format="%(levelname)s %(name)s: %(message)s",
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用启动时执行，退出时清理"""
    init_db()
    yield


app = FastAPI(title="AI 面试陪练平台", version="0.1.0", lifespan=lifespan)

# 允许前端（Vite dev server）跨域访问本 API
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ai.router)
app.include_router(interviews.router)
app.include_router(practices.router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-interview-coach"}


@app.get("/")
def root():
    return {"message": "欢迎使用 AI 面试陪练平台"}