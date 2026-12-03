from fastapi import FastAPI
from app.routers import interviews
from app.routers import ai, interviews      

app = FastAPI(title="AI 面试陪练平台", version="0.1.0")
app.include_router(interviews.router)
app.include_router(ai.router)               

@app.get("/health")
def health():
    """健康检查：给监控、Docker、CI 用的探针接口"""
    return {"status": "ok", "service": "ai-interview-coach"}


@app.get("/")
def root():
    return {"message": "欢迎使用 AI 面试陪练平台"}